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

it('resolves one version and reserves every tile before the first body', async () => {
  const mock = server()
  const write = vi.fn()
  const result = await downloadTiles(tiles, write, { request: mock.fetch })
  expect(mock.peak()).toBe(4)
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

it.each([null, '', '0', '-1', '5.5', '50000001', '25000000'])(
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
