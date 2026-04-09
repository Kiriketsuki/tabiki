import { computed } from 'vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { useTripViewportStore } from '@/domains/itinerary/stores/trip-viewport-store'
import {
  usePreferencesStore,
  type ListViewportMode,
} from '@/shared/stores/preferences-store'

interface DayIdentity {
  id: string
}

export interface ViewportDayState {
  readonly inViewport: boolean
  readonly dimmed: boolean
  readonly highlighted: boolean
  readonly shouldRender: boolean
}

export function sortItemsForList<T extends { time_start?: string; sort_order: number }>(
  items: readonly T[],
): T[] {
  return items.slice().sort((a, b) => {
    if (a.time_start && b.time_start) {
      if (a.time_start === b.time_start) {
        return a.sort_order - b.sort_order
      }
      return a.time_start < b.time_start ? -1 : 1
    }
    if (a.time_start) return -1
    if (b.time_start) return 1
    return a.sort_order - b.sort_order
  })
}

export function useViewportHighlight() {
  const viewport = useTripViewportStore()
  const preferences = usePreferencesStore()

  const mode = computed<ListViewportMode>(() => preferences.listViewportMode)

  const visibleDayIds = computed(() => new Set(
    viewport.visibleDays.map((day) => day.id),
  ))

  const hasVisibleDays = computed(() => visibleDayIds.value.size > 0)

  function setMode(nextMode: ListViewportMode): void {
    preferences.setListViewportMode(nextMode)
  }

  function toggleMode(): void {
    setMode(mode.value === 'highlight' ? 'filter' : 'highlight')
  }

  function classifyDay(day: DayIdentity): ViewportDayState {
    const inViewport = visibleDayIds.value.has(day.id)
    const shouldRender = mode.value === 'highlight' || inViewport
    return {
      inViewport,
      dimmed: !inViewport,
      highlighted: inViewport,
      shouldRender,
    }
  }

  function isDayInViewport(day: DayIdentity): boolean {
    return classifyDay(day).inViewport
  }

  function isDayDimmed(day: DayIdentity): boolean {
    return classifyDay(day).dimmed
  }

  function shouldRenderDay(day: DayIdentity): boolean {
    return classifyDay(day).shouldRender
  }

  function getRenderedDays<T extends PersistedDay>(days: readonly T[]): T[] {
    return days.filter(shouldRenderDay)
  }

  return {
    mode,
    visibleDayIds,
    hasVisibleDays,
    setMode,
    toggleMode,
    classifyDay,
    isDayInViewport,
    isDayDimmed,
    shouldRenderDay,
    getRenderedDays,
  }
}
