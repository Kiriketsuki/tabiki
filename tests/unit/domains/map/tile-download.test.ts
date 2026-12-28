import { expect, it, vi } from 'vitest'
import { downloadTiles } from '@/domains/map/services/tile-download'

const version = '20261220_080001_pt'
const root = 'https://tiles.openfreemap.org/planet'
const metadata = JSON.stringify({
  tiles: [root + '/' + version + '/{z}/{x}/{y}.pbf'],
})
const tiles = Array.from({ length: 8 }, (_, i) => '3/' + i + '/0')

function server(length: string | null = '3', getLength = length) {
  let active = 0,
    peak = 0
  const calls: string[] = []
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    const { method } = init
    calls.push(method + ' ' + url)
    peak = Math.max(peak, ++active)
    await Promise.resolve()
    active--
    if (url === root) return new Response(metadata)
    const size = method === 'HEAD' ? length : getLength
    return new Response(method === 'HEAD' ? null : 'abc', {
      headers: size === null ? {} : { 'Content-Length': size },
    })
  })
  return { calls, fetch, peak: () => peak }
}

it('asks for 12 sizes at once, and loads 4 parts of the map at once', async () => {
  const many = Array.from({ length: 30 }, (_, i) => '5/' + i + '/0')
  const active = { HEAD: 0, GET: 0 }
  const peak = { HEAD: 0, GET: 0 }
  const mock = server()
  await downloadTiles(many, vi.fn(), {
    request: async (url, init) => {
      const method = init.method as 'HEAD' | 'GET'
      peak[method] = Math.max(peak[method], ++active[method])
      await new Promise((done) => setTimeout(done, 1))
      active[method]--
      return mock.fetch(url, init)
    },
  })
  expect(peak).toEqual({ HEAD: 12, GET: 4 })
})

it('resolves one version and reserves every tile before the first body', async () => {
  const mock = server()
  const write = vi.fn()
  const sized = vi.fn()
  const result = await downloadTiles(tiles, write, {
    request: mock.fetch,
    sized,
  })
  expect(sized.mock.calls.flat()).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  expect(mock.calls).toEqual([
    'GET ' + root,
    ...['HEAD', 'GET'].flatMap((method) =>
      tiles.map(
        (key) => method + ' ' + root + '/' + version + '/' + key + '.pbf',
      ),
    ),
  ])
  expect(result).toMatchObject({ version, storageBytes: 24 })
  expect(result.downloadBytes).toBeGreaterThanOrEqual(metadata.length + 24)
  expect(write).toHaveBeenCalledTimes(8)
  for (const [, options] of mock.fetch.mock.calls) {
    expect(options).toMatchObject({
      referrerPolicy: 'strict-origin',
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
    })
  }
})

it('rejects 3001 tiles before any request', async () => {
  const mock = server()
  await expect(
    downloadTiles(Array<string>(3001).fill('0/0/0'), vi.fn(), {
      request: mock.fetch,
    }),
  ).rejects.toThrow('3,000')
  expect(mock.calls).toEqual([])
})

it.each([null, '', '-1', '5.5', '50000001', '25000000'])(
  'rejects length %s before tile bodies',
  async (length) => {
    const mock = server(length)
    await expect(
      downloadTiles(tiles.slice(0, 2), vi.fn(), { request: mock.fetch }),
    ).rejects.toThrow()
    expect(mock.calls.filter((c) => c.startsWith('GET'))).toEqual([
      'GET ' + root,
    ])
  },
)

it('rejects a changed length without a retry', async () => {
  const mock = server('3', '4')
  const write = vi.fn()
  await expect(
    downloadTiles(tiles, write, { request: mock.fetch }),
  ).rejects.toThrow('changed')
  expect(write).not.toHaveBeenCalled()
  expect(mock.calls.length).toBeLessThanOrEqual(13)
})

it('rejects an untrusted template and invalid tile addresses', async () => {
  const request = vi.fn(() =>
    Promise.resolve(
      new Response(metadata.replace(root, 'https://example.com')),
    ),
  )
  await expect(downloadTiles(['1/2/1'], vi.fn(), { request })).rejects.toThrow()
  expect(request).not.toHaveBeenCalled()
  await expect(downloadTiles(tiles, vi.fn(), { request })).rejects.toThrow()
  expect(request).toHaveBeenCalledTimes(1)
})

it('allows the exact limit including the chunked metadata reserve', async () => {
  const mock = server(String(50_000_000 - 65_536))
  const result = await downloadTiles(['0/0/0'], vi.fn(), {
    request: mock.fetch,
  })
  expect(result.downloadBytes).toBe(50_000_000)
  expect(result.metadataBytes).toBeNull()
})

function unreliable(failures: number, size = '3') {
  const mock = server(size)
  let attempts = 0
  const request = (url: string, options: RequestInit) => {
    if (
      url.endsWith('/3/0/0.pbf') &&
      options.method === 'GET' &&
      ++attempts <= failures
    ) {
      if (attempts % 2) return Promise.reject(new TypeError('No signal'))
      return Promise.resolve(new Response(null, { status: 503 }))
    }
    return mock.fetch(url, options)
  }
  return { request, attempts: () => attempts }
}

it('counts repeated bodies after a network error and a server failure', async () => {
  const mock = unreliable(2)
  const result = await downloadTiles(tiles, vi.fn(), mock)
  expect(mock.attempts()).toBe(3)
  expect(result.downloadBytes).toBe(65536 + 30)
})

it('stops after the fourth failure', async () => {
  const mock = unreliable(4)
  await expect(downloadTiles(tiles, vi.fn(), mock)).rejects.toThrow()
  expect(mock.attempts()).toBe(4)
})

it('reserves the repeat before a second body request', async () => {
  const mock = unreliable(1, '25000000')
  await expect(downloadTiles([tiles[0]], vi.fn(), mock)).rejects.toThrow(
    '50 MB',
  )
  expect(mock.attempts()).toBe(1)
})

it.each([200, 204, 404])(
  'stores an empty tile for status %i among eight tiles',
  async (status) => {
    const mock = server()
    const write = vi.fn()
    const request = (url: string, options: RequestInit) =>
      url.endsWith('/3/0/0.pbf')
        ? Promise.resolve(
            new Response(null, {
              status,
              headers: status === 200 ? { 'Content-Length': '0' } : {},
            }),
          )
        : mock.fetch(url, options)
    const result = await downloadTiles(tiles, write, { request })
    expect(write).toHaveBeenCalledWith(tiles[0], new ArrayBuffer(0))
    expect(write).toHaveBeenCalledTimes(8)
    expect(result.storageBytes).toBe(21)
  },
)
