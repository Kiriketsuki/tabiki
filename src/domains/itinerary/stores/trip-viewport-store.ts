import { ref, computed } from 'vue'
import { defineStore } from 'pinia'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

// ── Types ────────────────────────────────────────────────────────────────

export interface TimeWindow {
  readonly start: number
  readonly end: number
}

export type PlaybackSpeed = 0.5 | 1 | 1.5 | 2

export interface ViewportState {
  readonly window: TimeWindow
  readonly playhead: number // ms since epoch
  readonly zoom: number // 1.0 = full trip, higher = zoomed in
  readonly isPlaying: boolean
  readonly playbackSpeed: PlaybackSpeed
  readonly followPlayhead: boolean
}

// ── Helpers ──────────────────────────────────────────────────────────────

export function dayStartMs(day: PersistedDay): number {
  return new Date(day.date + 'T00:00:00Z').getTime()
}

export function dayEndMs(day: PersistedDay): number {
  return dayStartMs(day) + 86_400_000 - 1
}

export function itemTimeToMs(
  dayDate: string,
  time: string | undefined,
): number | null {
  if (!time) return null
  const parts = time.split(':').map(Number)
  const [h, m, s = 0] = parts
  if (Number.isNaN(h) || Number.isNaN(m)) return null
  return (
    new Date(dayDate + 'T00:00:00Z').getTime() +
    h * 3_600_000 +
    m * 60_000 +
    s * 1_000
  )
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

// ── Store ────────────────────────────────────────────────────────────────

export const useTripViewportStore = defineStore('trip-viewport', () => {
  const context = useTripContextStore()

  // ── Trip time bounds ────────────────────────────────────────────────

  const tripStart = computed<number>(() => {
    const days = context.days
    if (days.length === 0) return 0
    return days.reduce((acc, d) => Math.min(acc, dayStartMs(d)), Infinity)
  })

  const tripEnd = computed<number>(() => {
    const days = context.days
    if (days.length === 0) return 0
    return days.reduce((acc, d) => Math.max(acc, dayEndMs(d)), -Infinity)
  })

  const tripDuration = computed(() => tripEnd.value - tripStart.value)

  // ── State ───────────────────────────────────────────────────────────

  const windowStart = ref(0)
  const windowEnd = ref(0)
  const playhead = ref(0)
  const zoom = ref(1.0)
  const isPlaying = ref(false)
  const playbackSpeed = ref<PlaybackSpeed>(1)
  const followPlayhead = ref(true)

  // ── Computed ────────────────────────────────────────────────────────

  const window = computed<TimeWindow>(() => ({
    start: windowStart.value,
    end: windowEnd.value,
  }))

  const windowDuration = computed(() => windowEnd.value - windowStart.value)

  const visibleDays = computed<readonly PersistedDay[]>(() => {
    const ws = windowStart.value
    const we = windowEnd.value
    return context.days.filter((day) => {
      const ds = dayStartMs(day)
      const de = dayEndMs(day)
      return de >= ws && ds <= we
    })
  })

  const visibleItems = computed<readonly PersistedItem[]>(() => {
    const result: PersistedItem[] = []
    const ws = windowStart.value
    const we = windowEnd.value

    for (const day of visibleDays.value) {
      const dayItems = context.itemsByDayId.get(day.id) ?? []
      for (const item of dayItems) {
        const itemMs = itemTimeToMs(day.date, item.time_start)
        if (itemMs === null || (itemMs >= ws && itemMs <= we)) {
          result.push(item)
        }
      }
    }

    return result
  })

  const activeItem = computed<PersistedItem | null>(() => {
    const ph = playhead.value
    let closest: PersistedItem | null = null
    let closestDist = Infinity

    for (const day of context.days) {
      const dayItems = context.itemsByDayId.get(day.id) ?? []
      for (const item of dayItems) {
        const itemMs = itemTimeToMs(day.date, item.time_start)
        if (itemMs === null) continue
        const dist = Math.abs(itemMs - ph)
        if (dist < closestDist) {
          closestDist = dist
          closest = item
        }
      }
    }

    return closest
  })

  // ── Actions ─────────────────────────────────────────────────────────

  function initializeToFullTrip(): void {
    windowStart.value = tripStart.value
    windowEnd.value = tripEnd.value
    playhead.value = tripStart.value
    zoom.value = 1.0
    isPlaying.value = false
  }

  function setWindow(start: number, end: number): void {
    windowStart.value = clamp(start, tripStart.value, tripEnd.value)
    windowEnd.value = clamp(end, tripStart.value, tripEnd.value)

    if (windowStart.value > windowEnd.value) {
      const tmp = windowStart.value
      windowStart.value = windowEnd.value
      windowEnd.value = tmp
    }
  }

  function slideWindow(deltaMs: number): void {
    const duration = windowDuration.value

    // Window already spans the full trip — nowhere to slide
    if (duration >= tripDuration.value) {
      windowStart.value = tripStart.value
      windowEnd.value = tripEnd.value
      return
    }

    let newStart = windowStart.value + deltaMs
    let newEnd = windowEnd.value + deltaMs

    if (newStart < tripStart.value) {
      newStart = tripStart.value
      newEnd = newStart + duration
    }
    if (newEnd > tripEnd.value) {
      newEnd = tripEnd.value
      newStart = newEnd - duration
    }

    windowStart.value = newStart
    windowEnd.value = newEnd
  }

  function setPlayhead(ms: number): void {
    playhead.value = clamp(ms, tripStart.value, tripEnd.value)
  }

  function advancePlayhead(deltaMs: number): void {
    const next = playhead.value + deltaMs * playbackSpeed.value
    playhead.value = clamp(next, tripStart.value, tripEnd.value)

    if (playhead.value >= tripEnd.value) {
      isPlaying.value = false
    }

    if (followPlayhead.value) {
      const halfWindow = windowDuration.value / 2
      setWindow(playhead.value - halfWindow, playhead.value + halfWindow)
    }
  }

  function setZoom(newZoom: number): void {
    const minZoom = 1.0
    const maxZoom = Math.max(context.days.length, 4)
    zoom.value = clamp(newZoom, minZoom, maxZoom)

    const newDuration = tripDuration.value / zoom.value
    const center = (windowStart.value + windowEnd.value) / 2
    setWindow(center - newDuration / 2, center + newDuration / 2)
  }

  function togglePlay(): void {
    isPlaying.value = !isPlaying.value
  }

  function cycleSpeed(): void {
    const speeds: PlaybackSpeed[] = [1, 1.5, 2, 0.5]
    const idx = speeds.indexOf(playbackSpeed.value)
    playbackSpeed.value = speeds[(idx + 1) % speeds.length]
  }

  function toggleFollow(): void {
    followPlayhead.value = !followPlayhead.value
  }

  function reset(): void {
    windowStart.value = 0
    windowEnd.value = 0
    playhead.value = 0
    zoom.value = 1.0
    isPlaying.value = false
    playbackSpeed.value = 1
    followPlayhead.value = true
  }

  return {
    tripStart,
    tripEnd,
    tripDuration,
    window,
    windowStart: computed(() => windowStart.value),
    windowEnd: computed(() => windowEnd.value),
    windowDuration,
    playhead: computed(() => playhead.value),
    zoom: computed(() => zoom.value),
    isPlaying: computed(() => isPlaying.value),
    playbackSpeed: computed(() => playbackSpeed.value),
    followPlayhead: computed(() => followPlayhead.value),
    visibleDays,
    visibleItems,
    activeItem,
    initializeToFullTrip,
    setWindow,
    slideWindow,
    setPlayhead,
    advancePlayhead,
    setZoom,
    togglePlay,
    cycleSpeed,
    toggleFollow,
    reset,
  }
})
