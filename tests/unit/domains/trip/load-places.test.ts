// @vitest-environment node
import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetModules()
})

function phone(failure?: 'read' | 'write') {
  vi.stubGlobal('location', new URL('capacitor://localhost/'))
  vi.stubGlobal('navigator', { languages: ['de-DE'] })
  const fetchFile = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(readFileSync('public/places/de.txt', 'utf8')),
    )
  vi.stubGlobal('fetch', fetchFile)
  const kept = new Map<string, Response>()
  const refuse = () => Promise.reject(new Error('The cache is unavailable.'))
  vi.stubGlobal('caches', {
    open: () =>
      Promise.resolve({
        match: (key: string) =>
          failure === 'read'
            ? refuse()
            : Promise.resolve(kept.get(key)?.clone()),
        put: (key: string, answer: Response) => {
          if (failure === 'write') return refuse()
          // WebKit resolves a relative address against the page before this check.
          const url = new URL(key, location.href)
          if (!['http:', 'https:'].includes(url.protocol))
            return Promise.reject(
              new TypeError('The cache needs a web address.'),
            )
          kept.set(key, answer)
          return Promise.resolve()
        },
      }),
  })
  return fetchFile
}

async function findLisbon() {
  const { loadPlaces } = await import('@/domains/trip/places/load-places')
  const list = await loadPlaces()
  // The form can open before the names in the phone language arrive.
  await vi.waitFor(() => {
    expect(list.search('Lissabon')[0]).toMatchObject({
      alias: 'Lissabon',
      place: { name: 'Lisbon', country: 'PT' },
    })
  })
}

it('finds Lissabon on an iPhone and keeps the German names for the next start', async () => {
  const fetchFile = phone()
  await findLisbon()
  vi.resetModules()
  await findLisbon()
  expect(fetchFile).toHaveBeenCalledOnce()
  expect(fetchFile).toHaveBeenCalledWith('/places/de.txt')
})

it.each(['read', 'write'] as const)(
  'uses the file in the app even if the cache refuses a %s',
  async (failure) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    phone(failure)
    await findLisbon()
    expect(log).toHaveBeenCalledOnce()
  },
)
