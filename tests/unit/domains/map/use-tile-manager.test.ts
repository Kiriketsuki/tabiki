import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useTileManagerStore } from '@/domains/map/stores/use-tile-manager'

const STORAGE_KEY = 'trkip:map-tiles'

const storageMap = new Map<string, string>()
const mockLocalStorage = {
  getItem: vi.fn((key: string) => storageMap.get(key) ?? null),
  setItem: vi.fn((key: string, value: string) => storageMap.set(key, value)),
}

class MemoryCache {
  private readonly entries = new Map<string, Response>()

  async put(request: RequestInfo | URL, response: Response): Promise<void> {
    const key =
      typeof request === 'string'
        ? request
        : request instanceof URL
          ? request.href
          : request.url
    await Promise.resolve()
    this.entries.set(key, response)
  }

  async match(request: RequestInfo | URL): Promise<Response | undefined> {
    const key =
      typeof request === 'string'
        ? request
        : request instanceof URL
          ? request.href
          : request.url
    await Promise.resolve()
    return this.entries.get(key)
  }

  async delete(request: RequestInfo | URL): Promise<boolean> {
    const key =
      typeof request === 'string'
        ? request
        : request instanceof URL
          ? request.href
          : request.url
    await Promise.resolve()
    return this.entries.delete(key)
  }
}

const memoryCache = new MemoryCache()
const cachesMock = {
  open: vi.fn(() => Promise.resolve(memoryCache)),
}

Object.defineProperty(window, 'localStorage', { value: mockLocalStorage })
Object.defineProperty(window, 'caches', { value: cachesMock })

describe('useTileManagerStore', () => {
  beforeEach(() => {
    storageMap.clear()
    mockLocalStorage.getItem.mockClear()
    mockLocalStorage.setItem.mockClear()
    cachesMock.open.mockClear()
    setActivePinia(createPinia())
  })

  it('registers a region and marks it available after a successful download', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('pmtiles', { status: 200 }))),
    )

    const store = useTileManagerStore()
    store.registerTripRegion({
      tripId: 'japan-2026',
      name: 'Tokyo',
      bbox: [139, 35, 140, 36],
      pmtilesUrl: 'https://example.com/japan.pmtiles',
      expiresAt: '2099-01-01T00:00:00.000Z',
    })

    const region = await store.downloadRegion('japan-2026')

    expect(region?.status).toBe('available')
    expect(store.hasCachedTiles('japan-2026')).toBe(true)
    expect(storageMap.get(STORAGE_KEY)).toContain('available')
  })

  it('rejects a non-HTTPS pmtilesUrl in registerTripRegion', () => {
    const store = useTileManagerStore()

    expect(() =>
      store.registerTripRegion({
        tripId: 'japan-2026',
        name: 'Tokyo',
        bbox: [139, 35, 140, 36],
        pmtilesUrl: 'http://192.168.1.1/japan.pmtiles',
        expiresAt: '2099-01-01T00:00:00.000Z',
      }),
    ).toThrow('Invalid tile URL: only HTTPS URLs are allowed')
  })

  it('rejects a non-HTTPS pmtilesUrl in downloadRegion', async () => {
    // Bypass registerTripRegion validation by seeding localStorage directly.
    storageMap.set(
      STORAGE_KEY,
      JSON.stringify({
        regions: {
          'japan-2026': {
            id: 'map-region:japan-2026',
            tripId: 'japan-2026',
            name: 'Tokyo',
            bbox: [139, 35, 140, 36],
            zoomMin: 0,
            zoomMax: 14,
            pmtilesUrl: 'http://192.168.1.1/japan.pmtiles',
            bytesEstimate: 0,
            status: 'remote',
            downloadedAt: null,
            expiresAt: '2099-01-01T00:00:00.000Z',
          },
        },
      }),
    )

    const store = useTileManagerStore()
    const result = await store.downloadRegion('japan-2026')

    expect(result?.status).toBe('remote')
    expect(store.currentError).toBe(
      'Invalid tile URL: only HTTPS URLs are allowed',
    )
  })

  it('prunes expired regions', () => {
    const store = useTileManagerStore()
    store.registerTripRegion({
      tripId: 'japan-2026',
      name: 'Tokyo',
      bbox: [139, 35, 140, 36],
      pmtilesUrl: 'https://example.com/japan.pmtiles',
      expiresAt: '2000-01-01T00:00:00.000Z',
    })

    expect(store.getRegion('japan-2026')).toBeNull()
  })
})
