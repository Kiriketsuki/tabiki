import { defineStore } from 'pinia'
import { ref } from 'vue'

export type TripCardStyle = 'compact' | 'cover'
export type ListViewportMode = 'highlight' | 'filter'
export type SheetDetent = 'peek' | 'half' | 'full'
export type WaveformWindowMode = 'current' | 'all'
export type WaveformVisibility = 'expanded' | 'minimized' | 'hidden'

export interface FieldJournalPosition {
  x: number
  y: number
}

export interface WaveformWindow {
  mode: WaveformWindowMode
  startYear: number | null
  endYear: number | null
}

interface Preferences {
  tripCardStyle: TripCardStyle
  listViewportMode: ListViewportMode
  mapStripHeight: number
  defaultHomeCurrency: string
  hasCompletedFirstTrip: boolean
  guidedPlanningEnabled: boolean
  fieldJournalPosition: FieldJournalPosition
  fieldJournalCollapsed: boolean
  waveformWindow: WaveformWindow
  waveformVisibility: WaveformVisibility
  sheetDetentByTrip: Record<string, SheetDetent>
  onboardingDismissedTrips: Record<string, boolean>
}

const STORAGE_KEY = 'trkip:preferences'
const DEFAULT_MAP_STRIP_HEIGHT = 240

const DEFAULT_PREFERENCES: Preferences = {
  tripCardStyle: 'compact',
  listViewportMode: 'highlight',
  mapStripHeight: DEFAULT_MAP_STRIP_HEIGHT,
  defaultHomeCurrency: 'USD',
  hasCompletedFirstTrip: false,
  guidedPlanningEnabled: false,
  fieldJournalPosition: { x: 16, y: 16 },
  fieldJournalCollapsed: false,
  waveformWindow: { mode: 'current', startYear: null, endYear: null },
  waveformVisibility: 'expanded',
  sheetDetentByTrip: {},
  onboardingDismissedTrips: {},
}

function isFieldJournalPosition(value: unknown): value is FieldJournalPosition {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as FieldJournalPosition).x === 'number' &&
    typeof (value as FieldJournalPosition).y === 'number' &&
    Number.isFinite((value as FieldJournalPosition).x) &&
    Number.isFinite((value as FieldJournalPosition).y)
  )
}

function isWaveformWindow(value: unknown): value is WaveformWindow {
  if (typeof value !== 'object' || value === null) return false
  const obj = value as Record<string, unknown>
  if (obj.mode !== 'current' && obj.mode !== 'all') return false
  const startOk = obj.startYear === null || typeof obj.startYear === 'number'
  const endOk = obj.endYear === null || typeof obj.endYear === 'number'
  return startOk && endOk
}

function isDetentMap(value: unknown): value is Record<string, SheetDetent> {
  if (typeof value !== 'object' || value === null) return false
  for (const v of Object.values(value as Record<string, unknown>)) {
    if (v !== 'peek' && v !== 'half' && v !== 'full') return false
  }
  return true
}

function isBooleanMap(value: unknown): value is Record<string, boolean> {
  if (typeof value !== 'object' || value === null) return false
  for (const v of Object.values(value as Record<string, unknown>)) {
    if (typeof v !== 'boolean') return false
  }
  return true
}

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
    if (
      obj.listViewportMode === 'highlight' ||
      obj.listViewportMode === 'filter'
    ) {
      result.listViewportMode = obj.listViewportMode
    }
    if (
      typeof obj.mapStripHeight === 'number' &&
      Number.isFinite(obj.mapStripHeight) &&
      obj.mapStripHeight >= 0
    ) {
      result.mapStripHeight = obj.mapStripHeight
    }
    if (
      typeof obj.defaultHomeCurrency === 'string' &&
      obj.defaultHomeCurrency.length > 0
    ) {
      result.defaultHomeCurrency = obj.defaultHomeCurrency
    }
    if (typeof obj.hasCompletedFirstTrip === 'boolean') {
      result.hasCompletedFirstTrip = obj.hasCompletedFirstTrip
    }
    if (typeof obj.guidedPlanningEnabled === 'boolean') {
      result.guidedPlanningEnabled = obj.guidedPlanningEnabled
    }
    if (isFieldJournalPosition(obj.fieldJournalPosition)) {
      result.fieldJournalPosition = obj.fieldJournalPosition
    }
    if (typeof obj.fieldJournalCollapsed === 'boolean') {
      result.fieldJournalCollapsed = obj.fieldJournalCollapsed
    }
    if (isWaveformWindow(obj.waveformWindow)) {
      result.waveformWindow = obj.waveformWindow
    }
    if (
      obj.waveformVisibility === 'expanded' ||
      obj.waveformVisibility === 'minimized' ||
      obj.waveformVisibility === 'hidden'
    ) {
      result.waveformVisibility = obj.waveformVisibility
    }
    if (isDetentMap(obj.sheetDetentByTrip)) {
      result.sheetDetentByTrip = obj.sheetDetentByTrip
    }
    if (isBooleanMap(obj.onboardingDismissedTrips)) {
      result.onboardingDismissedTrips = obj.onboardingDismissedTrips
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

export const usePreferencesStore = defineStore('preferences', () => {
  const stored = readStoredPreferences()
  const tripCardStyle = ref<TripCardStyle>(
    stored?.tripCardStyle ?? DEFAULT_PREFERENCES.tripCardStyle,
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
  const hasCompletedFirstTrip = ref<boolean>(
    stored?.hasCompletedFirstTrip ?? DEFAULT_PREFERENCES.hasCompletedFirstTrip,
  )
  const guidedPlanningEnabled = ref<boolean>(
    stored?.guidedPlanningEnabled ?? DEFAULT_PREFERENCES.guidedPlanningEnabled,
  )
  const fieldJournalPosition = ref<FieldJournalPosition>({
    ...(stored?.fieldJournalPosition ??
      DEFAULT_PREFERENCES.fieldJournalPosition),
  })
  const fieldJournalCollapsed = ref<boolean>(
    stored?.fieldJournalCollapsed ?? DEFAULT_PREFERENCES.fieldJournalCollapsed,
  )
  const waveformWindow = ref<WaveformWindow>({
    ...(stored?.waveformWindow ?? DEFAULT_PREFERENCES.waveformWindow),
  })
  const waveformVisibility = ref<WaveformVisibility>(
    stored?.waveformVisibility ?? DEFAULT_PREFERENCES.waveformVisibility,
  )
  const sheetDetentByTrip = ref<Record<string, SheetDetent>>({
    ...(stored?.sheetDetentByTrip ?? DEFAULT_PREFERENCES.sheetDetentByTrip),
  })
  const onboardingDismissedTrips = ref<Record<string, boolean>>({
    ...(stored?.onboardingDismissedTrips ??
      DEFAULT_PREFERENCES.onboardingDismissedTrips),
  })

  function persist(): void {
    writeStoredPreferences({
      tripCardStyle: tripCardStyle.value,
      listViewportMode: listViewportMode.value,
      mapStripHeight: mapStripHeight.value,
      defaultHomeCurrency: defaultHomeCurrency.value,
      hasCompletedFirstTrip: hasCompletedFirstTrip.value,
      guidedPlanningEnabled: guidedPlanningEnabled.value,
      fieldJournalPosition: fieldJournalPosition.value,
      fieldJournalCollapsed: fieldJournalCollapsed.value,
      waveformWindow: waveformWindow.value,
      waveformVisibility: waveformVisibility.value,
      sheetDetentByTrip: sheetDetentByTrip.value,
      onboardingDismissedTrips: onboardingDismissedTrips.value,
    })
  }

  function setTripCardStyle(style: TripCardStyle): void {
    tripCardStyle.value = style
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

  function setFirstTripCompleted(completed: boolean): void {
    hasCompletedFirstTrip.value = completed
    persist()
  }

  function setGuidedPlanningEnabled(enabled: boolean): void {
    guidedPlanningEnabled.value = enabled
    persist()
  }

  function setFieldJournalPosition(next: FieldJournalPosition): void {
    fieldJournalPosition.value = { x: next.x, y: next.y }
    persist()
  }

  function setFieldJournalCollapsed(collapsed: boolean): void {
    fieldJournalCollapsed.value = collapsed
    persist()
  }

  function setWaveformWindow(next: WaveformWindow): void {
    waveformWindow.value = { ...next }
    persist()
  }

  function setWaveformVisibility(next: WaveformVisibility): void {
    waveformVisibility.value = next
    persist()
  }

  function setSheetDetent(tripSlug: string, detent: SheetDetent): void {
    sheetDetentByTrip.value = {
      ...sheetDetentByTrip.value,
      [tripSlug]: detent,
    }
    persist()
  }

  function forgetTrip(slug: string) {
    delete sheetDetentByTrip.value[slug]
    delete onboardingDismissedTrips.value[slug]
    persist()
  }

  function getSheetDetent(tripSlug: string): SheetDetent {
    return sheetDetentByTrip.value[tripSlug] ?? 'half'
  }

  function isOnboardingDismissed(tripSlug: string): boolean {
    return onboardingDismissedTrips.value[tripSlug] === true
  }

  function setOnboardingDismissed(tripSlug: string, dismissed: boolean): void {
    if (dismissed) {
      onboardingDismissedTrips.value = {
        ...onboardingDismissedTrips.value,
        [tripSlug]: true,
      }
    } else {
      const next = { ...onboardingDismissedTrips.value }
      delete next[tripSlug]
      onboardingDismissedTrips.value = next
    }
    persist()
  }

  return {
    tripCardStyle,
    listViewportMode,
    mapStripHeight,
    defaultHomeCurrency,
    hasCompletedFirstTrip,
    guidedPlanningEnabled,
    fieldJournalPosition,
    fieldJournalCollapsed,
    waveformWindow,
    waveformVisibility,
    sheetDetentByTrip,
    onboardingDismissedTrips,
    setTripCardStyle,
    setListViewportMode,
    setMapStripHeight,
    setDefaultHomeCurrency,
    setFirstTripCompleted,
    setGuidedPlanningEnabled,
    setFieldJournalPosition,
    setFieldJournalCollapsed,
    setWaveformWindow,
    setWaveformVisibility,
    setSheetDetent,
    forgetTrip,
    getSheetDetent,
    isOnboardingDismissed,
    setOnboardingDismissed,
  }
})
