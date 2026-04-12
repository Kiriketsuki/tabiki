import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { usePreferencesStore } from '@/shared/stores/preferences-store'

const STORAGE_KEY = 'trkip:preferences'

const storageMap = new Map<string, string>()
const mockLocalStorage = {
  getItem: vi.fn((key: string) => storageMap.get(key) ?? null),
  setItem: vi.fn((key: string, value: string) => storageMap.set(key, value)),
}

Object.defineProperty(window, 'localStorage', { value: mockLocalStorage })

describe('usePreferencesStore', () => {
  beforeEach(() => {
    storageMap.clear()
    mockLocalStorage.getItem.mockClear()
    mockLocalStorage.setItem.mockClear()
    setActivePinia(createPinia())
  })

  it('starts with the full default preference set', () => {
    const store = usePreferencesStore()

    expect(store.tripCardStyle).toBe('compact')
    expect(store.tripViewMode).toBe('cards')
    expect(store.listViewportMode).toBe('highlight')
    expect(store.mapStripHeight).toBe(240)
  })

  it('persists trip view, viewport mode, and map strip height changes', () => {
    const store = usePreferencesStore()

    store.setTripViewMode('list')
    store.setListViewportMode('filter')
    store.setMapStripHeight(401.7)

    expect(mockLocalStorage.setItem).toHaveBeenLastCalledWith(
      STORAGE_KEY,
      JSON.stringify({
        tripCardStyle: 'compact',
        tripViewMode: 'list',
        listViewportMode: 'filter',
        mapStripHeight: 402,
        defaultHomeCurrency: 'USD',
      }),
    )
  })

  it('reads persisted values back into a new store instance', () => {
    storageMap.set(
      STORAGE_KEY,
      JSON.stringify({
        tripCardStyle: 'cover',
        tripViewMode: 'list',
        listViewportMode: 'filter',
        mapStripHeight: 360,
      }),
    )

    const store = usePreferencesStore()

    expect(store.tripCardStyle).toBe('cover')
    expect(store.tripViewMode).toBe('list')
    expect(store.listViewportMode).toBe('filter')
    expect(store.mapStripHeight).toBe(360)
  })

  it('ignores invalid stored values and falls back to defaults', () => {
    storageMap.set(
      STORAGE_KEY,
      JSON.stringify({
        tripCardStyle: 'wide',
        tripViewMode: 'grid',
        listViewportMode: 'none',
        mapStripHeight: -20,
      }),
    )

    const store = usePreferencesStore()

    expect(store.tripCardStyle).toBe('compact')
    expect(store.tripViewMode).toBe('cards')
    expect(store.listViewportMode).toBe('highlight')
    expect(store.mapStripHeight).toBe(240)
  })
})
