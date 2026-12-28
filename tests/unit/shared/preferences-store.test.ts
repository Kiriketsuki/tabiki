import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

    expect(store.listViewportMode).toBe('highlight')
    expect(store.mapStripHeight).toBe(240)
  })

  it('persists viewport mode and map strip height changes', () => {
    // An older version saved this setting, which had no effect.
    storageMap.set(STORAGE_KEY, JSON.stringify({ tripCardStyle: 'cover' }))
    const store = usePreferencesStore()

    store.setListViewportMode('filter')
    store.setMapStripHeight(401.7)

    const lastCall = mockLocalStorage.setItem.mock.calls.at(-1)
    expect(lastCall?.[0]).toBe(STORAGE_KEY)
    const payload = JSON.parse(lastCall?.[1] ?? '{}')
    expect(payload).not.toHaveProperty('tripCardStyle')
    expect(payload.listViewportMode).toBe('filter')
    expect(payload.mapStripHeight).toBe(402)
    expect(payload.defaultHomeCurrency).toBe('USD')
  })

  it('reads persisted values back into a new store instance', () => {
    storageMap.set(
      STORAGE_KEY,
      JSON.stringify({
        listViewportMode: 'filter',
        mapStripHeight: 360,
      }),
    )

    const store = usePreferencesStore()

    expect(store.listViewportMode).toBe('filter')
    expect(store.mapStripHeight).toBe(360)
  })

  it('ignores invalid stored values and falls back to defaults', () => {
    storageMap.set(
      STORAGE_KEY,
      JSON.stringify({
        listViewportMode: 'none',
        mapStripHeight: -20,
      }),
    )

    const store = usePreferencesStore()

    expect(store.listViewportMode).toBe('highlight')
    expect(store.mapStripHeight).toBe(240)
  })
})

describe('The first currency of a phone', () => {
  const currencyWith = (language: string, saved?: object) => {
    storageMap.clear()
    if (saved) storageMap.set(STORAGE_KEY, JSON.stringify(saved))
    vi.spyOn(navigator, 'language', 'get').mockReturnValue(language)
    setActivePinia(createPinia())
    return usePreferencesStore().defaultHomeCurrency
  }
  afterEach(() => vi.restoreAllMocks())

  it('comes from the region of the phone', () => {
    expect(currencyWith('en-SG')).toBe('SGD')
    expect(currencyWith('de-DE')).toBe('EUR')
  })

  it('stays the saved one, also in another region', () => {
    expect(currencyWith('en-SG', { defaultHomeCurrency: 'JPY' })).toBe('JPY')
    expect(currencyWith('en-SG', { defaultHomeCurrency: 'USD' })).toBe('USD')
  })

  it('comes from the region when the phone saved only other settings', () => {
    expect(currencyWith('en-SG', { mapStripHeight: 300 })).toBe('SGD')
  })
})
