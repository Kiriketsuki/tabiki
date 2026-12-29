import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { selectArea } from '@/domains/map/services/saved-area'
import {
  saveMap,
  savedMaps,
  forgetTripMap,
  withMapAccess,
  MapBusy,
  restoreMap,
  readTile,
  removeMap,
  tileKeyOf,
  type SavedMap,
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
    // Without a name, a browser looks through all caches.
    match: async (key: string, options?: MultiCacheQueryOptions) => {
      const names = options?.cacheName ? [options.cacheName] : stores.keys()
      for (const name of names) {
        const found = stores.has(name) && (await caches.open(name)).match(key)
        if (found && (await found)) return found
      }
    },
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
  expect((await readTile(manifest, area.tiles[0]))?.byteLength).toBe(3)
  const cache = stores.get(manifest.cache)!
  cache.delete([...cache.keys()][0])
  expect(await restoreMap(trip)).toBeNull()
  expect(request).not.toHaveBeenCalled()
})

it('saves a removable map in the phone app without asking the browser', async () => {
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
  const map = await saveMap(trip, area, { request })
  expect(map.persistent).toBe(false)
  expect(persist).not.toHaveBeenCalled()
  expect(await restoreMap(trip)).toEqual(map)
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
  expect((await readTile(map, key))?.byteLength).toBe(0)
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
  const map = await saveMap(trip, area, { request })
  const key = localStorage.key(0)!
  localStorage.setItem(key, '{')
  const beside = [...stores.get(map.cache)!.keys()].at(-1)!
  stores.get(map.cache)!.set(beside, new Response('{'))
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

it('reads each tile only from its own map', async () => {
  const first = await saveMap(trip, area, { request })
  const second = await saveMap('second', area, {
    request: async (url, options) => {
      const answer = await request(url, options)
      const isTile = options.method !== 'HEAD' && url.endsWith('.pbf')
      return isTile
        ? new Response('xyz', { headers: { 'Content-Length': '3' } })
        : answer
    },
  })
  const [tile] = area.tiles
  const text = (data: ArrayBuffer | null) =>
    data && Buffer.from(data).toString()
  expect(text(await readTile(first, tile))).toBe('abc')
  expect(text(await readTile(second, tile))).toBe('xyz')
  const entries = stores.get(second.cache)!
  entries.delete([...entries.keys()].find((key) => key.endsWith(tile))!)
  expect(await readTile(second, tile)).toBeNull()
  expect(await restoreMap('second')).toBeNull()
  expect(await restoreMap(trip)).toEqual(first)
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

describe('Issue 681: the phone ends the app just after "Map saved"', () => {
  const list = 'tabiki:saved-map:' + trip
  const names = () => [...stores.keys()]
  /** The phone writes localStorage to its disk late. So an older list comes back. */
  async function stopAfter<T>(work: () => Promise<T>): Promise<T> {
    const onDisk = localStorage.getItem(list)
    const result = await work()
    if (onDisk === null) localStorage.removeItem(list)
    else localStorage.setItem(list, onDisk)
    return result
  }
  /** A cache can also stay when the phone ends the app during its delete. */
  const copyOf = (map: SavedMap) => new Map(stores.get(map.cache))

  it('finds the first map again and writes its list', async () => {
    const map = await stopAfter(() => saveMap(trip, area, { request }))
    expect(localStorage.getItem(list)).toBeNull()
    expect(await restoreMap(trip)).toEqual(map)
    expect(JSON.parse(localStorage.getItem(list)!)).toEqual(map)
    expect((await readTile(map, map.tiles[0]))?.byteLength).toBe(3)
  })

  it('finds the first map for each part of the page that asks at the same time', async () => {
    const map = await stopAfter(() => saveMap(trip, area, { request }))
    expect(
      await Promise.all([
        restoreMap(trip),
        restoreMap(trip, 'bodies'),
        restoreMap(trip),
      ]),
    ).toEqual([map, map, map])
  })

  it('finds the new map after a second save', async () => {
    const old = await saveMap(trip, area, { request })
    const next = await stopAfter(() => saveMap(trip, area, { request }))
    expect(JSON.parse(localStorage.getItem(list)!)).toEqual(old)
    expect(names()).toEqual([next.cache])
    expect(await restoreMap(trip)).toEqual(next)
  })

  it('takes the newer map when the older one is still there', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 1) })
    const old = await saveMap(trip, area, { request })
    const tiles = copyOf(old)
    vi.setSystemTime(Date.UTC(2026, 11, 2))
    const next = await stopAfter(() => saveMap(trip, area, { request }))
    vi.useRealTimers()
    stores.set(old.cache, tiles)
    expect(await restoreMap(trip)).toEqual(next)
  })

  it('takes the older map when the newer one lacks a tile', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 1) })
    const old = await saveMap(trip, area, { request })
    const tiles = copyOf(old)
    vi.setSystemTime(Date.UTC(2026, 11, 2))
    const next = await stopAfter(() => saveMap(trip, area, { request }))
    vi.useRealTimers()
    stores.set(old.cache, tiles)
    const entries = stores.get(next.cache)!
    entries.delete([...entries.keys()][0])
    expect(await restoreMap(trip)).toEqual(old)
  })

  it('never takes a download that did not end', async () => {
    const controller = new AbortController()
    let left = new Map<string, Response>()
    const progress = (done: number, total: number) => {
      if (done < total) return
      left = new Map([...stores.values()][0])
      controller.abort()
    }
    await expect(
      saveMap(trip, area, { request, progress, signal: controller.signal }),
    ).rejects.toThrow()
    expect(left.size).toBe(area.tiles.length)
    stores.set(`tabiki-map-${trip}:${crypto.randomUUID()}`, left)
    expect(await restoreMap(trip)).toBeNull()
    expect(localStorage.getItem(list)).toBeNull()
  })

  it('repairs a damaged list from the one beside the tiles', async () => {
    const map = await saveMap(trip, area, { request })
    localStorage.setItem(list, '{')
    expect(await restoreMap(trip)).toEqual(map)
    expect(JSON.parse(localStorage.getItem(list)!)).toEqual(map)
  })

  it('refuses a list that belongs to another cache or trip', async () => {
    const map = await stopAfter(() => saveMap(trip, area, { request }))
    const entries = copyOf(map)
    stores.clear()
    stores.set(`tabiki-map-${trip}:${crypto.randomUUID()}`, entries)
    stores.set(`tabiki-map-other:${crypto.randomUUID()}`, entries)
    expect(await restoreMap(trip)).toBeNull()
    expect(await restoreMap('other')).toBeNull()
  })

  it.each(['cancel', 'space'])(
    'keeps the map when the next save ends with %s',
    async (reason) => {
      const map = await stopAfter(() => saveMap(trip, area, { request }))
      const controller = new AbortController()
      if (reason === 'space')
        estimate.mockResolvedValueOnce({ usage: 999, quota: 1000 })
      await expect(
        saveMap(trip, area, {
          request,
          progress: () => controller.abort(),
          signal: controller.signal,
        }),
      ).rejects.toThrow()
      expect(names()).toEqual([map.cache])
      expect(await restoreMap(trip)).toEqual(map)
    },
  )

  it('offers the map when a person needs space', async () => {
    const map = await stopAfter(() => saveMap(trip, area, { request }))
    expect(await savedMaps()).toEqual([map])
    expect(await removeMap(map)).toBe(true)
    expect(names()).toEqual([])
  })

  it('keeps a removed map away when its list comes back', async () => {
    const map = await saveMap(trip, area, { request })
    expect(await stopAfter(() => removeMap(map))).toBe(true)
    expect(localStorage.getItem(list)).not.toBeNull()
    expect(await restoreMap(trip)).toBeNull()
    expect(await savedMaps()).toEqual([])
  })

  it('removes an older copy too, so that it cannot come back', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 1) })
    const old = await saveMap(trip, area, { request })
    const tiles = copyOf(old)
    vi.setSystemTime(Date.UTC(2026, 11, 2))
    const next = await saveMap(trip, area, { request })
    vi.useRealTimers()
    stores.set(old.cache, tiles)
    expect(await removeMap(next)).toBe(true)
    expect(names()).toEqual([])
    expect(await restoreMap(trip)).toBeNull()
  })

  /** Two finished copies, as after a stop in the middle of a second save. */
  async function twoCopies(second = Date.UTC(2026, 11, 2)) {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 1) })
    const old = await saveMap(trip, area, { request })
    const tiles = copyOf(old)
    vi.setSystemTime(second)
    const next = await saveMap(trip, area, { request })
    vi.useRealTimers()
    stores.set(old.cache, tiles)
    return { old, next }
  }
  const name = (map: SavedMap) =>
    localStorage.setItem(list, JSON.stringify(map))
  const loseTile = (map: SavedMap) => {
    const entries = stores.get(map.cache)!
    entries.delete([...entries.keys()][0])
  }

  it('offers and removes the map that the trip shows, and not an older one', async () => {
    const { old, next } = await twoCopies()
    name(old)
    expect(await savedMaps()).toEqual([next])
    expect(await removeMap(next)).toBe(true)
    expect(names()).toEqual([])
    expect(await restoreMap(trip)).toBeNull()
  })

  it.each([
    ['the same time', Date.UTC(2026, 11, 1)],
    ['a clock that went back', Date.UTC(2026, 10, 1)],
  ])('leaves no copy after a removal with %s', async (_when, second) => {
    await twoCopies(second)
    const [offered] = await savedMaps()
    expect(offered).toEqual(await restoreMap(trip))
    expect(await removeMap(offered)).toBe(true)
    expect(names()).toEqual([])
    expect(await restoreMap(trip)).toBeNull()
  })

  it('keeps the new map when a person confirms an older choice', async () => {
    const { old, next } = await twoCopies()
    for (const named of [old, next]) {
      name(named)
      expect(await removeMap(old)).toBe(false)
      expect(await restoreMap(trip)).toEqual(next)
    }
  })

  it('removes the map when the phone has no room for its list', async () => {
    const map = await stopAfter(() => saveMap(trip, area, { request }))
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError')
    })
    expect(await savedMaps()).toEqual([map])
    expect(await removeMap(map)).toBe(true)
    expect(names()).toEqual([])
    expect(await restoreMap(trip)).toBeNull()
  })

  it('removes the map that a full check chose', async () => {
    const { old, next } = await twoCopies()
    const entries = stores.get(next.cache)!
    const [tile] = entries.keys()
    entries.set(tile, new Response('x', { headers: { 'Content-Length': '3' } }))
    expect(await restoreMap(trip, 'bodies')).toEqual(old)
    expect(await removeMap(old)).toBe(true)
    expect(names()).toEqual([])
  })

  it('offers a map that lacks a tile, because it still needs space', async () => {
    const map = await saveMap(trip, area, { request })
    loseTile(map)
    expect(await restoreMap(trip)).toBeNull()
    expect(await savedMaps()).toEqual([map])
    expect(await removeMap(map)).toBe(true)
    expect(names()).toEqual([])
    expect(localStorage.getItem(list)).toBeNull()
  })

  it.each(['cancel', 'space', 'list'])(
    'keeps the only whole map when the next save ends with %s',
    async (reason) => {
      const { old, next } = await twoCopies()
      loseTile(next)
      const controller = new AbortController()
      if (reason === 'space')
        estimate.mockResolvedValueOnce({ usage: 999, quota: 1000 })
      const full = vi.spyOn(localStorage, 'setItem')
      if (reason === 'list')
        full.mockImplementation(() => {
          throw new DOMException('Full', 'QuotaExceededError')
        })
      await expect(
        saveMap(trip, area, {
          request,
          progress: () => controller.abort(),
          signal: controller.signal,
        }),
      ).rejects.toThrow()
      full.mockRestore()
      expect(await restoreMap(trip)).toEqual(old)
    },
  )

  it('removes nothing while a save of this map runs', async () => {
    const map = await saveMap(trip, area, { request })
    await withMapAccess(trip, () =>
      expect(removeMap(map)).rejects.toBeInstanceOf(MapBusy),
    )
    expect(await restoreMap(trip)).toEqual(map)
  })

  /** The phone cannot delete the older copy, and its clock can go back before the save. */
  async function saveOverA(minutes: number) {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 1) })
    const old = await saveMap(trip, area, { request })
    vi.spyOn(caches, 'delete').mockRejectedValueOnce(new Error('No delete'))
    vi.setSystemTime(Date.UTC(2026, 11, 1, 0, minutes))
    const next = await saveMap(trip, area, { request })
    vi.useRealTimers()
    expect(names()).toEqual([old.cache, next.cache])
    return { old, next }
  }

  it.each([-1, 0, 1])(
    'shows and removes the last save when the clock moved by %i minutes',
    async (minutes) => {
      const { old, next } = await saveOverA(minutes)
      for (const named of [next, old]) {
        name(named)
        expect(await savedMaps()).toEqual([next])
        expect(await restoreMap(trip)).toEqual(next)
      }
      expect(await removeMap(old)).toBe(false)
      expect(await removeMap(next)).toBe(true)
      expect(names()).toEqual([])
    },
  )

  it('keeps the last save during the next one when the clock went back', async () => {
    const { next } = await saveOverA(-1)
    await failToSave()
    expect(await restoreMap(trip)).toEqual(next)
  })

  it('shows and removes the last save when an older version made the first', async () => {
    const { old, next } = await saveOverA(-1)
    // An older version wrote no list beside the tiles and no number into the name.
    const cache = `tabiki-map-${trip}:ffffffff-ffff-4fff-bfff-ffffffffffff`
    const tiles = copyOf(old)
    tiles.delete([...tiles.keys()].at(-1)!)
    stores.delete(old.cache)
    stores.set(cache, tiles)
    name({ ...old, cache })
    expect(await savedMaps()).toEqual([next])
    // The list in localStorage is the only one of this map, and the removal finds it.
    expect(await removeMap(next)).toBe(true)
    expect(names()).toEqual([])
    expect(await restoreMap(trip)).toBeNull()
  })

  /** The phone refuses each use of this copy, but it still names it. */
  async function whileRefused<T>(map: SavedMap, work: () => Promise<T>) {
    const [open, remove] = [caches.open, caches.delete].map((call) =>
      call.bind(caches),
    ) as [typeof caches.open, typeof caches.delete]
    const refuse = (name: string) =>
      name === map.cache ? Promise.reject(new Error('No answer')) : undefined
    const opened = vi
      .spyOn(caches, 'open')
      .mockImplementation((name) => refuse(name) ?? open(name))
    const removed = vi
      .spyOn(caches, 'delete')
      .mockImplementation((name) => refuse(name) ?? remove(name))
    try {
      return await work()
    } finally {
      opened.mockRestore()
      removed.mockRestore()
    }
  }

  it('shows the last save when the phone refused the older copy all the time', async () => {
    let last = await saveMap(trip, area, { request })
    // The same trouble can come again after normal saves.
    for (let time = 0; time < 3; time++) {
      const older = await saveMap(trip, area, { request })
      localStorage.removeItem(list)
      last = await whileRefused(older, () => saveMap(trip, area, { request }))
      localStorage.removeItem(list)
      expect(names()).toEqual([older.cache, last.cache])
      expect(await restoreMap(trip)).toEqual(last)
    }
  })

  /** The disk gives no answer for the list beside the tiles of this copy. */
  function breakList(map: SavedMap) {
    const entries = stores.get(map.cache)!
    const key = [...entries.keys()].at(-1)!
    const response = new Response('{}')
    vi.spyOn(response, 'clone').mockReturnValue(response)
    vi.spyOn(response, 'text').mockRejectedValue(new Error('No answer'))
    entries.set(key, response)
  }

  it('finds the good map beside a copy with an unreadable list', async () => {
    const { old, next } = await saveOverA(1)
    breakList(old)
    expect(await restoreMap(trip)).toEqual(next)
    expect(await savedMaps()).toEqual([next])
    localStorage.removeItem(list)
    expect(await restoreMap(trip)).toEqual(next)
    // The unreadable copy could be a newer one, so the app removes nothing.
    await expect(removeMap(next)).rejects.toThrow('no answer')
    expect(names()).toEqual([old.cache, next.cache])
  })

  it('takes the older map when the tiles of the newer one give no answer', async () => {
    const { old, next } = await saveOverA(1)
    const open = caches.open.bind(caches)
    vi.spyOn(caches, 'open').mockImplementation(async (name) => {
      const cache = await open(name)
      if (name !== next.cache) return cache
      return {
        ...cache,
        match: (key: string) =>
          key.endsWith('/list')
            ? cache.match(key)
            : Promise.reject(new Error('No answer')),
      } as Cache
    })
    expect(await restoreMap(trip)).toEqual(old)
  })

  const failToSave = async () => {
    estimate.mockResolvedValueOnce({ usage: 1, quota: 1 })
    await expect(saveMap(trip, area, { request })).rejects.toThrow()
  }
  /** One read fails, and the next one works again. */
  function failOnce(map: SavedMap, part: 'list' | 'tile') {
    const responses = [...stores.get(map.cache)!.values()]
    const response = responses.at(part === 'list' ? -1 : 0)!
    vi.spyOn(response, 'clone').mockImplementationOnce(() => {
      throw new Error('No answer')
    })
  }

  it.each(['list', 'tile'] as const)(
    'keeps the only map when one read of its %s fails during the next save',
    async (part) => {
      const map = await stopAfter(() => saveMap(trip, area, { request }))
      failOnce(map, part)
      await failToSave()
      expect(await restoreMap(trip, 'bodies')).toEqual(map)
    },
  )

  it('keeps the whole map when a newer one has a damaged tile', async () => {
    const { old, next } = await saveOverA(1)
    const entries = stores.get(next.cache)!
    const [tile] = entries.keys()
    entries.set(tile, new Response('x', { headers: { 'Content-Length': '3' } }))
    // With two copies, the headers alone are not enough.
    expect(await restoreMap(trip)).toEqual(old)
    expect(await savedMaps()).toEqual([old])
    await failToSave()
    expect(await restoreMap(trip, 'bodies')).toEqual(old)
  })

  it.each(['list', 'tile'] as const)(
    'refuses an older choice when one read of the %s of the new map fails',
    async (part) => {
      const { old, next } = await saveOverA(1)
      name(old)
      failOnce(next, part)
      expect(await removeMap(old)).toBe(false)
      expect(await restoreMap(trip)).toEqual(next)
    },
  )

  it('frees the space of a damaged map without a list in localStorage', async () => {
    const map = await stopAfter(() => saveMap(trip, area, { request }))
    loseTile(map)
    expect(await restoreMap(trip)).toBeNull()
    expect(await savedMaps()).toEqual([map])
    expect(await removeMap(map)).toBe(true)
    expect(names()).toEqual([])
  })

  it('makes room from a copy with a damaged list before the next save', async () => {
    const map = await stopAfter(() => saveMap(trip, area, { request }))
    const entries = stores.get(map.cache)!
    entries.set([...entries.keys()].at(-1)!, new Response('{'))
    estimate.mockImplementationOnce(() =>
      Promise.resolve({ quota: stores.has(map.cache) ? 0 : 1e9, usage: 0 }),
    )
    const next = await saveMap(trip, area, { request })
    expect(names()).toEqual([next.cache])
  })

  it.each(['first', 'second'])(
    'keeps the new map when its own cache gives no answer in the %s save',
    async (which) => {
      const old =
        which === 'second' ? await saveMap(trip, area, { request }) : undefined
      const open = caches.open.bind(caches)
      let failed = 0
      vi.spyOn(caches, 'open').mockImplementation(async (name) => {
        const cache = await open(name)
        return {
          ...cache,
          match: (key: string) => {
            const isNew = name !== old?.cache && !stores.get(name)?.has(key)
            if (!isNew || !key.endsWith('/list')) return cache.match(key)
            failed++
            return Promise.reject(new Error('No answer'))
          },
        } as Cache
      })
      const map = await saveMap(trip, area, { request })
      expect(names()).toEqual([map.cache])
      expect(await restoreMap(trip, 'bodies')).toEqual(map)
      // The app has no reason to ask the cache that it fills now.
      expect(failed).toBe(0)
    },
  )

  it('removes the older copies only after the new map is there', async () => {
    const { old, next } = await saveOverA(1)
    const during: string[][] = []
    const last = await saveMap(trip, area, {
      request,
      progress: () => during.push(names()),
    })
    for (const seen of during)
      expect(seen).toEqual([old.cache, next.cache, last.cache])
    expect(names()).toEqual([last.cache])
    expect(await restoreMap(trip)).toEqual(last)
  })

  it('leaves a running download alone when a person removes the map', async () => {
    const map = await saveMap(trip, area, { request })
    const running = `tabiki-map-${trip}:${crypto.randomUUID()}`
    stores.set(running, new Map())
    expect(await removeMap(map)).toBe(true)
    expect(names()).toEqual([running])
  })

  it('keeps the map of a deleted trip away when its list comes back', async () => {
    await saveMap(trip, area, { request })
    await stopAfter(() => forgetTripMap(trip))
    expect(localStorage.getItem(list)).not.toBeNull()
    expect(await restoreMap(trip)).toBeNull()
  })

  it('writes no list while another part deletes the map', async () => {
    await stopAfter(() => saveMap(trip, area, { request }))
    await withMapAccess(trip, async () => {
      await restoreMap(trip)
      expect(localStorage.getItem(list)).toBeNull()
      await forgetTripMap(trip)
    })
    expect(localStorage.getItem(list)).toBeNull()
    expect(await restoreMap(trip)).toBeNull()
  })

  it('writes no list back when "Delete all trips" comes after any look', async () => {
    const has = caches.has.bind(caches)
    let looks = 0
    for (let at = 1; at === 1 || looks >= at - 1; at++) {
      await stopAfter(() => saveMap(trip, area, { request }))
      looks = 0
      const look = vi.spyOn(caches, 'has').mockImplementation(async (name) => {
        const isThere = await has(name)
        // This delete does not wait for the lock of the map.
        if (++looks === at) {
          stores.clear()
          localStorage.removeItem(list)
        }
        return isThere
      })
      await restoreMap(trip)
      look.mockRestore()
      if (looks < at) break
      expect(names()).toEqual([])
      expect(localStorage.getItem(list), `delete after look ${at}`).toBeNull()
    }
    expect(looks).toBeGreaterThan(2)
  })

  it('shows the map when the phone has no room for the list', async () => {
    const map = await stopAfter(() => saveMap(trip, area, { request }))
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError')
    })
    expect(await restoreMap(trip)).toEqual(map)
  })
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
