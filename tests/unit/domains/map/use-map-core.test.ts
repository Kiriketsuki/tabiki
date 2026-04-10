import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  useMapCoreStore,
  type MapViewportState,
} from '@/domains/map/stores/use-map-core'

const storage = new Map<string, string>()
const mockLocalStorage = {
  getItem: vi.fn((key: string) => storage.get(key) ?? null),
  setItem: vi.fn((key: string, value: string) => storage.set(key, value)),
}

Object.defineProperty(window, 'localStorage', {
  value: mockLocalStorage,
})

describe('useMapCoreStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    storage.clear()
    vi.clearAllMocks()
  })

  it('persists and restores map viewport state per trip', () => {
    const store = useMapCoreStore()
    const viewport: MapViewportState = {
      center: [139.7671, 35.6812],
      zoom: 10,
      bearing: 15,
      pitch: 35,
    }

    store.setActiveTripKey('japan-2026')
    store.saveViewport(viewport)

    expect(store.getSavedViewport()).toEqual(viewport)
    expect(mockLocalStorage.setItem).toHaveBeenCalledOnce()
  })

  it('returns null when stored viewport payload is invalid', () => {
    storage.set('trkip:map:viewport:japan-2026', '{"center":[1],"zoom":"bad"}')
    const store = useMapCoreStore()

    expect(store.getSavedViewport('japan-2026')).toBeNull()
  })

  it('tracks the active trip key and saved viewport presence', () => {
    const store = useMapCoreStore()
    store.setActiveTripKey('japan-2026')

    expect(store.activeTripKey).toBe('japan-2026')
    expect(store.hasSavedViewport()).toBe(false)

    store.saveViewport({
      center: [139.7, 35.6],
      zoom: 8,
      bearing: 0,
      pitch: 0,
    })

    expect(store.hasSavedViewport()).toBe(true)
  })
})
