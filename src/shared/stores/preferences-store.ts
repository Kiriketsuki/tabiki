import { defineStore } from 'pinia'
import { ref } from 'vue'

export type TripCardStyle = 'compact' | 'cover'
export type TripViewMode = 'cards' | 'list'
export type ListViewportMode = 'highlight' | 'filter'

interface Preferences {
  tripCardStyle: TripCardStyle
  tripViewMode: TripViewMode
  listViewportMode: ListViewportMode
  mapStripHeight: number
  defaultHomeCurrency: string
}

const STORAGE_KEY = 'trkip:preferences'
const DEFAULT_MAP_STRIP_HEIGHT = 240

const DEFAULT_PREFERENCES: Preferences = {
  tripCardStyle: 'compact',
  tripViewMode: 'cards',
  listViewportMode: 'highlight',
  mapStripHeight: DEFAULT_MAP_STRIP_HEIGHT,
  defaultHomeCurrency: 'USD',
}

/**
 * Reads stored preferences from localStorage.
 * Returns a partial preferences object or null if nothing valid is stored.
 */
function readStoredPreferences(): Partial<Preferences> | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) {
      return null
    }
    const parsed: unknown = JSON.parse(stored)
    if (typeof parsed !== 'object' || parsed === null) {
      return null
    }
    const result: Partial<Preferences> = {}
    const obj = parsed as Record<string, unknown>
    if (obj.tripCardStyle === 'compact' || obj.tripCardStyle === 'cover') {
      result.tripCardStyle = obj.tripCardStyle
    }
    if (obj.tripViewMode === 'cards' || obj.tripViewMode === 'list') {
      result.tripViewMode = obj.tripViewMode
    }
    if (
      obj.listViewportMode === 'highlight'
      || obj.listViewportMode === 'filter'
    ) {
      result.listViewportMode = obj.listViewportMode
    }
    if (
      typeof obj.mapStripHeight === 'number'
      && Number.isFinite(obj.mapStripHeight)
      && obj.mapStripHeight >= 0
    ) {
      result.mapStripHeight = obj.mapStripHeight
    }
    if (typeof obj.defaultHomeCurrency === 'string' && obj.defaultHomeCurrency.length > 0) {
      result.defaultHomeCurrency = obj.defaultHomeCurrency
    }
    return Object.keys(result).length > 0 ? result : null
  } catch {
    return null
  }
}

function writeStoredPreferences(prefs: Preferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // Silently ignore — preferences will still work in-session
  }
}

/**
 * usePreferencesStore — manages user preferences for the app.
 *
 * - `tripCardStyle`: how trip cards are displayed ('compact' | 'cover')
 * - `setTripCardStyle(style)`: updates the card style and persists to localStorage
 * - Persists preferences to localStorage under key `trkip:preferences`
 */
export const usePreferencesStore = defineStore('preferences', () => {
  const stored = readStoredPreferences()
  const tripCardStyle = ref<TripCardStyle>(
    stored?.tripCardStyle ?? DEFAULT_PREFERENCES.tripCardStyle,
  )
  const tripViewMode = ref<TripViewMode>(
    stored?.tripViewMode ?? DEFAULT_PREFERENCES.tripViewMode,
  )
  const listViewportMode = ref<ListViewportMode>(
    stored?.listViewportMode ?? DEFAULT_PREFERENCES.listViewportMode,
  )
  const mapStripHeight = ref<number>(
    stored?.mapStripHeight ?? DEFAULT_PREFERENCES.mapStripHeight,
  )
  const defaultHomeCurrency = ref<string>(
    stored?.defaultHomeCurrency ?? DEFAULT_PREFERENCES.defaultHomeCurrency,
  )

  function persist(): void {
    writeStoredPreferences({
      tripCardStyle: tripCardStyle.value,
      tripViewMode: tripViewMode.value,
      listViewportMode: listViewportMode.value,
      mapStripHeight: mapStripHeight.value,
      defaultHomeCurrency: defaultHomeCurrency.value,
    })
  }

  function setTripCardStyle(style: TripCardStyle): void {
    tripCardStyle.value = style
    persist()
  }

  function setTripViewMode(mode: TripViewMode): void {
    tripViewMode.value = mode
    persist()
  }

  function setListViewportMode(mode: ListViewportMode): void {
    listViewportMode.value = mode
    persist()
  }

  function setMapStripHeight(height: number): void {
    mapStripHeight.value = Math.max(0, Math.round(height))
    persist()
  }

  function setDefaultHomeCurrency(currency: string): void {
    defaultHomeCurrency.value = currency
    persist()
  }

  return {
    tripCardStyle,
    tripViewMode,
    listViewportMode,
    mapStripHeight,
    defaultHomeCurrency,
    setTripCardStyle,
    setTripViewMode,
    setListViewportMode,
    setMapStripHeight,
    setDefaultHomeCurrency,
  }
})
