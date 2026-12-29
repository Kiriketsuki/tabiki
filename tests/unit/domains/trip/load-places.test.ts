// @vitest-environment node
import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

it('finds Lissabon on an iPhone and keeps the German names for the next start', async () => {
  vi.stubGlobal('location', new URL('capacitor://localhost/'))
  vi.stubGlobal('navigator', { languages: ['de-DE'] })
  const fetchFile = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(readFileSync('public/places/de.txt', 'utf8')),
    )
  vi.stubGlobal('fetch', fetchFile)
  const kept = new Map<string, Response>()
  vi.stubGlobal('caches', {
    open: async () => ({
      match: async (key: string) => kept.get(key)?.clone(),
      put: async (key: string, answer: Response) => {
        // WebKit resolves a relative address against the page before this check.
        const url = new URL(key, location.href)
        if (!['http:', 'https:'].includes(url.protocol))
          throw new TypeError('The cache needs a web address.')
        kept.set(key, answer)
      },
    }),
  })

  for (const start of ['first start', 'next start']) {
    const { loadPlaces } = await import('@/domains/trip/places/load-places')
    const list = await loadPlaces()
    // The form can open before the names in the phone language arrive.
    await vi.waitFor(() => {
      expect(list.search('Lissabon')[0], start).toMatchObject({
        alias: 'Lissabon',
        place: { name: 'Lisbon', country: 'PT' },
      })
    })
    vi.resetModules()
  }
  expect(fetchFile).toHaveBeenCalledOnce()
  expect(fetchFile).toHaveBeenCalledWith('/places/de.txt')
})
