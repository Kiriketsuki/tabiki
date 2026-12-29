// @vitest-environment node
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cacheKey } from '@/shared/cache-key'

describe('Issue 452 & 644: planner-files and load-places cacheKey', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.resetModules()
  })

  function setupPhone(failure?: 'read' | 'write') {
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
    await vi.waitFor(() => {
      expect(list.search('Lissabon')[0]).toMatchObject({
        alias: 'Lissabon',
        place: { name: 'Lisbon', country: 'PT' },
      })
    })
  }

  it('finds Lissabon on capacitor:// and reuses cached names on next start', async () => {
    const fetchFile = setupPhone()
    await findLisbon()
    vi.resetModules()
    await findLisbon()
    expect(fetchFile).toHaveBeenCalledOnce()
    expect(fetchFile).toHaveBeenCalledWith('/places/de.txt')
  })

  it.each(['read', 'write'] as const)(
    'still loads localized place names when cache %s fails',
    async (failure) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {})
      setupPhone(failure)
      await findLisbon()
      expect(log).toHaveBeenCalledOnce()
    },
  )

  it('uses a web URL via cacheKey for the planner marker', () => {
    vi.stubGlobal('location', new URL('capacitor://localhost/'))
    expect(cacheKey('/__tabiki-planner__')).toBe(
      'https://tabiki.local/__tabiki-planner__',
    )
  })
})
