import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { selectArea } from '@/domains/map/services/saved-area'
import {
  saveMap,
  savedMaps,
  forgetTripMap,
  withMapAccess,
  MapBusy,
  restoreMap,
  openTileReader,
  removeMap,
  tileKeyOf,
} from '@/domains/map/services/saved-map'

vi.mock('@/shared/db/persistent-storage', () => ({
  areTripsKept: () =>
    navigator.storage?.persisted?.() ?? Promise.resolve(false),
  askToKeepTrips: () =>
    navigator.storage?.persist?.().catch(() => false) ?? Promise.resolve(false),
}))

const area = selectArea([], [{ lat: 38.7742, lng: -9.1342 }])
const version = '20261220_080001_pt'
const trip = 'sample'
const stores = new Map<string, Map<string, Response>>()
const persist = vi.fn(() => Promise.resolve(true))
const estimate = vi.fn(() => Promise.resolve({ quota: 1e9, usage: 1000 }))
const request = vi.fn((url: string, options: RequestInit) => {
  if (url.endsWith('/planet'))
    return Promise.resolve(
      new Response(
        JSON.stringify({
          tiles: [url + '/' + version + '/{z}/{x}/{y}.pbf'],
        }),
      ),
    )
  return Promise.resolve(
    new Response(options.method === 'HEAD' ? null : 'abc', {
      headers: { 'Content-Length': '3' },
    }),
  )
})
let full = false
beforeEach(() => {
  stores.clear()
  full = false
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    get length() {
      return values.size
    },
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
    removeItem: (key: string) => values.delete(key),
    key: (index: number) => [...values.keys()][index] ?? null,
  })
  vi.clearAllMocks()
  vi.stubGlobal('navigator', {
    storage: { persist, estimate, persisted: () => Promise.resolve(false) },
  })
  vi.stubGlobal('caches', {
    keys: () => Promise.resolve([...stores.keys()]),
    open: (name: string) => {
      const entries = stores.get(name) ?? new Map<string, Response>()
      stores.set(name, entries)
      return Promise.resolve({
        put: (key: string, value: Response) => {
          if (full) throw new DOMException('Storage full', 'QuotaExceededError')
          entries.set(key, value)
          return Promise.resolve()
        },
        match: (key: string) => Promise.resolve(entries.get(key)?.clone()),
      })
    },
    has: (name: string) => Promise.resolve(stores.has(name)),
    delete: (name: string) => Promise.resolve(stores.delete(name)),
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('restores a verified manifest and clears readiness when a tile disappears', async () => {
  const manifest = await saveMap(trip, area, { request })
  expect(manifest).toMatchObject({
    trip,
    version,
    persistent: true,
    stops: area.stops,
    overviewZoom: area.overviewZoom,
    tiles: area.tiles,
    storageBytes: 3 * area.tiles.length,
  })
  expect(persist).toHaveBeenCalledOnce()
  expect(estimate).toHaveBeenCalledOnce()
  request.mockClear()
  expect(await restoreMap(trip)).toEqual(manifest)
  expect(await restoreMap('different')).toBeNull()
  expect((await openTileReader(manifest).read(area.tiles[0]))?.byteLength).toBe(
    3,
  )
  const cache = stores.get(manifest.cache)!
  cache.delete([...cache.keys()][0])
  expect(await restoreMap(trip)).toBeNull()
  expect(request).not.toHaveBeenCalled()
})

it.each(['declined', 'unsupported', 'error'])(
  'keeps a readable map when persistence is %s',
  async (reason) => {
    if (reason === 'declined') persist.mockResolvedValueOnce(false)
    if (reason === 'unsupported') vi.stubGlobal('navigator', {})
    if (reason === 'error') {
      persist.mockRejectedValueOnce(new Error('Unavailable'))
      estimate.mockRejectedValueOnce(new Error('Unavailable'))
    }
    const map = await saveMap(trip, area, { request })
    expect(map.persistent).toBe(false)
    expect(await restoreMap(trip)).toEqual(map)
  },
)

it('saves the map while the browser still waits for the answer of the person', async () => {
  persist.mockReturnValueOnce(new Promise(() => {}))
  const map = await saveMap(trip, area, { request })
  expect(map.persistent).toBe(false)
  expect(await restoreMap(trip)).toEqual(map)
})

it('removes abandoned copies before the space check and keeps other trips', async () => {
  const active = await saveMap(trip, area, { request })
  const other = await saveMap(trip + '-other', area, { request })
  const partial = 'tabiki-map-' + trip + ':' + crypto.randomUUID()
  stores.set(partial, new Map())
  estimate.mockImplementationOnce(() =>
    Promise.resolve({ quota: stores.has(partial) ? 0 : 1e9, usage: 0 }),
  )
  const next = await saveMap(trip, area, { request })
  expect(stores.has(active.cache)).toBe(false)
  expect([...stores.keys()]).toEqual([other.cache, next.cache])
  expect(await restoreMap(other.trip)).toEqual(other)
})

it('reads each body before the switch and only checks headers on restart', async () => {
  const read = vi.spyOn(Response.prototype, 'arrayBuffer')
  const map = await saveMap(trip, area, { request })
  expect(read).toHaveBeenCalledTimes(2 * map.tiles.length)
  read.mockClear()
  expect(await restoreMap(trip)).toEqual(map)
  const entries = stores.get(map.cache)!
  const key = [...entries.keys()][0]
  entries.set(key, new Response('abc', { headers: { 'Content-Length': '99' } }))
  expect(await restoreMap(trip)).toBeNull()
  entries.delete(key)
  expect(await restoreMap(trip)).toBeNull()
  expect(read).not.toHaveBeenCalled()
})

it.each(['cancel', 'network', 'quota', 'space', 'manifest'])(
  'keeps the last map after %s',
  async (reason) => {
    const old = await saveMap(trip, area, { request })
    const controller = new AbortController()
    let offline = false
    const progress = () => {
      if (reason === 'cancel') controller.abort()
      if (reason === 'network') offline = true
      if (reason === 'quota') full = true
    }
    if (reason === 'space')
      estimate.mockResolvedValueOnce({ usage: 999, quota: 1000 })
    if (reason === 'manifest')
      vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
        throw new DOMException('Full', 'QuotaExceededError')
      })
    await expect(
      saveMap(trip, area, {
        request: (url, init) =>
          offline ? Promise.reject(new Error('No signal')) : request(url, init),
        progress,
        signal: controller.signal,
      }),
    ).rejects.toThrow()
    expect([...stores.keys()]).toEqual([old.cache])
    expect(await restoreMap(trip)).toEqual(old)
  },
)

it('distinguishes an empty tile from a missing one after restart', async () => {
  const key = area.tiles[0]
  const map = await saveMap(trip, area, {
    request: (url, init) =>
      url.endsWith('/' + key + '.pbf')
        ? Promise.resolve(new Response(null, { status: 204 }))
        : request(url, init),
  })
  expect((await openTileReader(map).read(key))?.byteLength).toBe(0)
  expect(await restoreMap(trip)).toEqual(map)
})

it('retires only the previous copy after successful verification', async () => {
  const old = await saveMap(trip, area, { request })
  const next = await saveMap(trip, area, { request })
  expect(next.cache).not.toBe(old.cache)
  expect([...stores.keys()]).toEqual([next.cache])
  expect(await restoreMap(trip)).toEqual(next)
})

it('refuses malformed metadata and missing cache support', async () => {
  await saveMap(trip, area, { request })
  const key = localStorage.key(0)!
  localStorage.setItem(key, '{')
  expect(await restoreMap(trip)).toBeNull()
  vi.stubGlobal('caches', undefined)
  await expect(saveMap(trip, area, { request })).rejects.toThrow()
})

it('rejects a partial cache before the switch', async () => {
  const old = await saveMap(trip, area, { request })
  const progress = (done: number, total: number) => {
    if (done === total) {
      for (const [key, cache] of stores) if (key !== old.cache) cache.clear()
    }
  }
  await expect(saveMap(trip, area, { request, progress })).rejects.toThrow(
    'lacks a tile',
  )
  expect([...stores.keys()]).toEqual([old.cache])
  expect(await restoreMap(trip)).toEqual(old)
})

it('offers only maps that still have a published copy on this phone', async () => {
  const kept = await saveMap(trip, area, { request })
  const lost = await saveMap('lost', area, { request })
  await caches.delete(lost.cache)
  localStorage.setItem('tabiki:saved-map:broken', '{')
  await caches.open('not-a-map')
  expect(await savedMaps()).toEqual([kept])
})

it('removes only the confirmed copy and never its replacement', async () => {
  const first = await saveMap(trip, area, { request })
  const other = await saveMap('other', area, { request })
  const replacement = await saveMap(trip, area, { request })
  expect(await removeMap(first)).toBe(false)
  expect(await restoreMap(trip)).toEqual(replacement)
  expect(await removeMap(replacement)).toBe(true)
  expect(await restoreMap(trip)).toBeNull()
  expect(stores.has(replacement.cache)).toBe(false)
  expect(await restoreMap('other')).toEqual(other)
})

it('checks the saved bytes as well as the headers before claiming flight readiness', async () => {
  const copy = await saveMap(trip, area, { request })
  const entries = stores.get(copy.cache)!
  const key = [...entries.keys()][0]
  entries.set(key, new Response('x', { headers: { 'Content-Length': '3' } }))
  expect(await restoreMap(trip)).toEqual(copy)
  expect(await restoreMap(trip, 'bodies')).toBeNull()
})

it('clears the map, its unfinished saves and a damaged record for only this trip', async () => {
  const first = await saveMap(trip, area, { request })
  const other = await saveMap(trip + '-two', area, { request })
  await caches.open('tabiki-map-sample:unfinished')
  localStorage.setItem('tabiki:saved-map:sample', '{')
  await forgetTripMap(trip)
  expect(stores.has(first.cache)).toBe(false)
  expect([...stores.keys()]).toEqual([other.cache])
  expect(localStorage.getItem('tabiki:saved-map:sample')).toBeNull()
  expect(await restoreMap(other.trip)).toEqual(other)
})

it('blocks deletion during a download of that trip only', async () => {
  await withMapAccess(trip, async () => {
    await expect(
      withMapAccess(trip, () => Promise.resolve(true)),
    ).rejects.toBeInstanceOf(MapBusy)
    expect(await withMapAccess('other', () => Promise.resolve(true))).toBe(true)
  })
  expect(await withMapAccess(trip, () => Promise.resolve(true))).toBe(true)
})

describe('Issue 488: the key of a tile from its own address', () => {
  it.each([
    'tabiki-today-1a2b://saved/14/7800/6133',
    'tabiki-1a2b://detail/14/7800/6133',
    'tabiki-1a2b://overview/14/7800/6133',
  ])('reads %s without the help of the browser', (address) => {
    // Chrome before version 130 gives '//saved/14/7800/6133' as the path.
    vi.stubGlobal(
      'URL',
      class {
        readonly pathname = address.slice(address.indexOf('//'))
      },
    )
    expect(tileKeyOf(address)).toBe('14/7800/6133')
    vi.unstubAllGlobals()
  })
})

describe('Issue 638: parallel tile verification and cached tile reader', () => {
  it('checks saved tiles in parallel instead of one by one', async () => {
    const map = await saveMap(trip, area, { request })
    const entries = stores.get(map.cache)!
    let active = 0
    let peak = 0
    vi.stubGlobal('caches', {
      keys: () => Promise.resolve([...stores.keys()]),
      has: (name: string) => Promise.resolve(stores.has(name)),
      delete: (name: string) => Promise.resolve(stores.delete(name)),
      open: () =>
        Promise.resolve({
          match: async (key: string) => {
            peak = Math.max(peak, ++active)
            await new Promise((resolve) => setTimeout(resolve, 2))
            active--
            return entries.get(key)?.clone()
          },
        }),
    })

    expect(await restoreMap(trip, 'bodies')).toEqual(map)
    expect(peak).toBeGreaterThan(1)
    expect(peak).toBeLessThanOrEqual(16)
  })

  it('opens the cache once when reading several tiles through openTileReader', async () => {
    const map = await saveMap(trip, area, { request })
    const entries = stores.get(map.cache)!
    const has = vi.fn((name: string) => Promise.resolve(stores.has(name)))
    const open = vi.fn(() =>
      Promise.resolve({
        match: (key: string) => Promise.resolve(entries.get(key)?.clone()),
      }),
    )
    vi.stubGlobal('caches', { has, open })

    const reader = openTileReader(map)
    const [first, second, unknown] = await Promise.all([
      reader.read(area.tiles[0]),
      reader.read(area.tiles[1]),
      reader.read('9/999/999'),
    ])

    expect(first?.byteLength).toBe(3)
    expect(second?.byteLength).toBe(3)
    expect(unknown).toBeNull()
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('returns null after removeMap even when the browser keeps an old cache handle alive', async () => {
    const map = await saveMap(trip, area, { request })
    const reader = openTileReader(map)
    expect((await reader.read(area.tiles[0]))?.byteLength).toBe(3)

    // Chromium keeps an already-opened Cache handle readable after caches.delete().
    await removeMap(map)
    expect(await reader.read(area.tiles[1])).toBeNull()
  })

  it('stops parallel verification on the first error and waits for in-flight reads to settle', async () => {
    const map = await saveMap(trip, area, { request })
    const entries = stores.get(map.cache)!
    const release: Array<() => void> = []
    let calls = 0
    vi.stubGlobal('caches', {
      keys: () => Promise.resolve([...stores.keys()]),
      has: (name: string) => Promise.resolve(stores.has(name)),
      delete: (name: string) => Promise.resolve(stores.delete(name)),
      open: () =>
        Promise.resolve({
          match: (key: string) => {
            calls++
            if (calls === 1)
              return Promise.reject(new Error('Cache read failed'))
            return new Promise<Response | undefined>((resolve) => {
              release.push(() => resolve(entries.get(key)?.clone()))
            })
          },
        }),
    })

    let settled = false
    const pending = restoreMap(trip, 'bodies').then((result) => {
      settled = true
      return result
    })

    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(release.length).toBe(15)
    expect(settled).toBe(false)

    for (const done of release) done()
    expect(await pending).toBeNull()
    expect(calls).toBe(16)
  })

  it('returns null without creating a cache when the saved cache is gone', async () => {
    const map = await saveMap(trip, area, { request })
    stores.delete(map.cache)
    const has = vi.fn(() => Promise.resolve(false))
    const open = vi.fn()
    vi.stubGlobal('caches', { has, open })

    const reader = openTileReader(map)
    expect(await reader.read(area.tiles[0])).toBeNull()
    expect(has).toHaveBeenCalledTimes(1)
    expect(open).not.toHaveBeenCalled()
  })
})
