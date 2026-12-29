import { afterEach, describe, expect, it, vi } from 'vitest'
import { cacheKey } from '@/shared/cache-key'

describe('Issue 452 & 637: planner-files and load-places cacheKey', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.resetModules()
  })

  it('uses cacheKey when caching localized place names in loadPlaces', async () => {
    const stored = new Map<string, Response>()
    const fakeCache = {
      match: vi.fn((key: string) => Promise.resolve(stored.get(key))),
      put: vi.fn((key: string, value: Response) => {
        stored.set(key, value)
        return Promise.resolve()
      }),
    }
    vi.stubGlobal('caches', {
      open: vi.fn().mockResolvedValue(fakeCache),
    })
    vi.stubGlobal('navigator', {
      ...navigator,
      languages: ['de-DE'],
    })
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('wrong-version\nMailand')),
    )

    const { loadPlaces } = await import('@/domains/trip/places/load-places')
    await loadPlaces()
    await vi.waitFor(() => expect(fakeCache.match).toHaveBeenCalled())

    expect(fakeCache.match).toHaveBeenCalledWith(cacheKey('/places/de.txt'))
  })

  it('uses cacheKey for the planner marker in CacheStorage', () => {
    expect(cacheKey('/__tabiki-planner__')).toMatch(/^https?:\/\//)
  })
})
