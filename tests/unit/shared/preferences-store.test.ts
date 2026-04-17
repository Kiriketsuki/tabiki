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
    expect(store.listViewportMode).toBe('highlight')
    expect(store.mapStripHeight).toBe(240)
  })

  it('persists viewport mode and map strip height changes', () => {
    const store = usePreferencesStore()

    store.setListViewportMode('filter')
    store.setMapStripHeight(401.7)

    const lastCall = mockLocalStorage.setItem.mock.calls.at(-1)
    expect(lastCall?.[0]).toBe(STORAGE_KEY)
    const payload = JSON.parse(lastCall?.[1] ?? '{}')
    expect(payload.tripCardStyle).toBe('compact')
    expect(payload.listViewportMode).toBe('filter')
    expect(payload.mapStripHeight).toBe(402)
    expect(payload.defaultHomeCurrency).toBe('USD')
  })

  it('reads persisted values back into a new store instance', () => {
    storageMap.set(
      STORAGE_KEY,
      JSON.stringify({
        tripCardStyle: 'cover',
        listViewportMode: 'filter',
        mapStripHeight: 360,
      }),
    )

    const store = usePreferencesStore()

    expect(store.tripCardStyle).toBe('cover')
    expect(store.listViewportMode).toBe('filter')
    expect(store.mapStripHeight).toBe(360)
  })

  it('ignores invalid stored values and falls back to defaults', () => {
    storageMap.set(
      STORAGE_KEY,
      JSON.stringify({
        tripCardStyle: 'wide',
        listViewportMode: 'none',
        mapStripHeight: -20,
      }),
    )

    const store = usePreferencesStore()

    expect(store.tripCardStyle).toBe('compact')
    expect(store.listViewportMode).toBe('highlight')
    expect(store.mapStripHeight).toBe(240)
  })
})
