# Feature Spec: F2.1 — Trip Viewport Store & Trip Context

**Issue**: #115
**PR**: #116
**Branch**: `feature/115-feature-f2-1-trip-viewport-store-trip-context`
**Parent Epic**: #3 (Itinerary Planner)

---

## Overview

Two Pinia stores that form the reactive backbone of the entire itinerary experience:

1. **`trip-context-store`** — manages which trip is currently open, loads the full trip data (trip + destinations + days + items + tags), and exposes trip-level CRUD operations.
2. **`trip-viewport-store`** — manages the temporal viewport: a free-sliding time window, playhead position, zoom level, and derived computed properties (visible days, visible items, active item).

Every downstream component (timeline, list view, item editor, route layer) subscribes to these stores. No component fetches trip data directly.

---

## Design Decisions

| #   | Decision                                                       | Rationale                                                                                                                |
| :-- | :------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------- |
| 1   | Two stores, not one                                            | Separation of concerns: trip identity/data vs. viewport state. Prevents a god store.                                     |
| 2   | Composition API style (`defineStore('name', () => {...})`)     | Matches existing codebase pattern (export-store, import-store).                                                          |
| 3   | Viewport uses absolute timestamps, not day-relative offsets    | Free-sliding viewport that can span partial days requires a continuous time axis.                                        |
| 4   | Items grouped by day_id lookup, not by time range              | An item's day membership is authoritative (FK). The viewport filters by day overlap + item time within day.              |
| 5   | Repository injected via function params, not imported directly | Matches existing pattern (export-store passes `findWithEverything` as a callback). Enables testing without module mocks. |
| 6   | Playhead clamped to trip bounds                                | Prevents playhead from drifting outside `[tripStart, tripEnd]`.                                                          |
| 7   | Zoom level is a numeric scale factor, not discrete steps       | Allows smooth pinch-to-zoom. UI can snap to discrete levels if desired.                                                  |

---

## Store Interfaces

### `trip-context-store`

```typescript
// src/domains/trip/stores/trip-context-store.ts

import { ref, computed } from 'vue'
import { defineStore } from 'pinia'
import type {
  FullTrip,
  PersistedTrip,
  PersistedDay,
  PersistedDestination,
} from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

export const useTripContextStore = defineStore('trip-context', () => {
  // ── State ──────────────────────────────────────────────────────────────
  const fullTrip = ref<FullTrip | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  // ── Computed ───────────────────────────────────────────────────────────
  const trip = computed<PersistedTrip | null>(
    () => fullTrip.value?.trip ?? null,
  )
  const days = computed<readonly PersistedDay[]>(
    () => fullTrip.value?.days ?? [],
  )
  const items = computed<readonly PersistedItem[]>(
    () => fullTrip.value?.items ?? [],
  )
  const destinations = computed<readonly PersistedDestination[]>(
    () => fullTrip.value?.destinations ?? [],
  )
  const tags = computed<readonly string[]>(() => fullTrip.value?.tags ?? [])
  const isLoaded = computed(() => fullTrip.value !== null)

  // Items indexed by day_id for O(1) lookup
  const itemsByDayId = computed<ReadonlyMap<string, readonly PersistedItem[]>>(
    () => {
      const map = new Map<string, PersistedItem[]>()
      for (const item of items.value) {
        const existing = map.get(item.day_id)
        if (existing) {
          existing.push(item)
        } else {
          map.set(item.day_id, [item])
        }
      }
      return map
    },
  )

  // ── Actions ────────────────────────────────────────────────────────────

  /** Load a trip by slug. Calls findWithEverything. */
  async function loadTrip(
    slug: string,
    findWithEverything: (slug: string) => Promise<FullTrip | null>,
  ): Promise<void> {
    if (loading.value) return
    loading.value = true
    error.value = null

    try {
      const result = await findWithEverything(slug)
      if (!result) {
        error.value = `Trip "${slug}" not found`
        return
      }
      fullTrip.value = result
    } catch (e: unknown) {
      error.value = e instanceof Error ? e.message : 'Failed to load trip'
    } finally {
      loading.value = false
    }
  }

  /** Refresh trip data (e.g. after an item CRUD operation). */
  async function refresh(
    findWithEverything: (slug: string) => Promise<FullTrip | null>,
  ): Promise<void> {
    const slug = trip.value?.slug
    if (!slug) return
    // Don't set loading = true for refresh (prevents UI flicker)
    try {
      const result = await findWithEverything(slug)
      if (result) {
        fullTrip.value = result
      }
    } catch {
      // Refresh failures are silent — stale data is better than error state
    }
  }

  /** Clear the active trip (e.g. navigating back to trips list). */
  function clear(): void {
    fullTrip.value = null
    loading.value = false
    error.value = null
  }

  return {
    // State (readonly computed — external mutation is silently rejected)
    fullTrip: computed(() => fullTrip.value),
    loading: computed(() => loading.value),
    error: computed(() => error.value),
    // Computed
    trip,
    days,
    items,
    destinations,
    tags,
    isLoaded,
    itemsByDayId,
    // Actions
    loadTrip,
    refresh,
    clear,
  }
})
```

### `trip-viewport-store`

```typescript
// src/domains/itinerary/stores/trip-viewport-store.ts

import { ref, computed } from 'vue'
import { defineStore } from 'pinia'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

// ── Types ────────────────────────────────────────────────────────────────

/** Absolute timestamp range (ms since epoch) */
export interface TimeWindow {
  readonly start: number // ms since epoch
  readonly end: number // ms since epoch
}

export type PlaybackSpeed = 1 | 2 | 4

export interface ViewportState {
  readonly window: TimeWindow
  readonly playhead: number // ms since epoch
  readonly zoom: number // 1.0 = full trip, higher = zoomed in
  readonly isPlaying: boolean
  readonly playbackSpeed: PlaybackSpeed
  readonly followPlayhead: boolean
}

// ── Helpers ──────────────────────────────────────────────────────────────

/** Convert a PersistedDay.date (ISO string "YYYY-MM-DD") to epoch ms at 00:00 UTC. */
export function dayStartMs(day: PersistedDay): number {
  return new Date(day.date + 'T00:00:00Z').getTime()
}

/** End of day = start of day + 24h - 1ms */
export function dayEndMs(day: PersistedDay): number {
  return dayStartMs(day) + 86_400_000 - 1
}

/** Convert item time_start "HH:MM" or "HH:MM:SS" within a day to epoch ms. */
export function itemTimeToMs(
  dayDate: string,
  time: string | undefined,
): number | null {
  if (!time) return null
  const parts = time.split(':').map(Number)
  const [h, m, s = 0] = parts
  return (
    new Date(dayDate + 'T00:00:00Z').getTime() +
    h * 3_600_000 +
    m * 60_000 +
    s * 1_000
  )
}

/** Clamp a value between min and max. */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

// ── Store ────────────────────────────────────────────────────────────────

export const useTripViewportStore = defineStore('trip-viewport', () => {
  const context = useTripContextStore()

  // ── Trip time bounds (derived from context) ─────────────────────────
  const tripStart = computed<number>(() => {
    const days = context.days
    if (days.length === 0) return 0
    return Math.min(...days.map(dayStartMs))
  })

  const tripEnd = computed<number>(() => {
    const days = context.days
    if (days.length === 0) return 0
    return Math.max(...days.map(dayEndMs))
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

  // ── Computed: current window ────────────────────────────────────────
  const window = computed<TimeWindow>(() => ({
    start: windowStart.value,
    end: windowEnd.value,
  }))

  const windowDuration = computed(() => windowEnd.value - windowStart.value)

  // ── Computed: visible days ──────────────────────────────────────────
  const visibleDays = computed<readonly PersistedDay[]>(() => {
    const ws = windowStart.value
    const we = windowEnd.value
    return context.days.filter((day) => {
      const ds = dayStartMs(day)
      const de = dayEndMs(day)
      // Day overlaps window if day doesn't end before window starts
      // and day doesn't start after window ends
      return de >= ws && ds <= we
    })
  })

  // ── Computed: visible items ─────────────────────────────────────────
  const visibleItems = computed<readonly PersistedItem[]>(() => {
    const result: PersistedItem[] = []
    const ws = windowStart.value
    const we = windowEnd.value

    for (const day of visibleDays.value) {
      const dayItems = context.itemsByDayId.get(day.id) ?? []
      for (const item of dayItems) {
        const itemMs = itemTimeToMs(day.date, item.time_start)
        // Items without a time_start are included if their day is visible
        if (itemMs === null || (itemMs >= ws && itemMs <= we)) {
          result.push(item)
        }
      }
    }

    return result
  })

  // ── Computed: active item (closest to playhead) ─────────────────────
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

  /** Initialize viewport to span the full trip. */
  function initializeToFullTrip(): void {
    windowStart.value = tripStart.value
    windowEnd.value = tripEnd.value
    playhead.value = tripStart.value
    zoom.value = 1.0
    isPlaying.value = false
  }

  /** Set the viewport window to an arbitrary range. Clamps to trip bounds. */
  function setWindow(start: number, end: number): void {
    windowStart.value = clamp(start, tripStart.value, tripEnd.value)
    windowEnd.value = clamp(end, tripStart.value, tripEnd.value)
    // Ensure start <= end
    if (windowStart.value > windowEnd.value) {
      const tmp = windowStart.value
      windowStart.value = windowEnd.value
      windowEnd.value = tmp
    }
  }

  /** Slide the viewport window by a delta (ms). */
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

  /** Set the playhead to an absolute position. Clamped to trip bounds. */
  function setPlayhead(ms: number): void {
    playhead.value = clamp(ms, tripStart.value, tripEnd.value)
  }

  /** Advance playhead by deltaMs (used during playback animation). */
  function advancePlayhead(deltaMs: number): void {
    const next = playhead.value + deltaMs * playbackSpeed.value
    playhead.value = clamp(next, tripStart.value, tripEnd.value)

    // Stop playback if we've reached the end
    if (playhead.value >= tripEnd.value) {
      isPlaying.value = false
    }

    // Follow mode: recenter window on playhead
    if (followPlayhead.value) {
      const halfWindow = windowDuration.value / 2
      setWindow(playhead.value - halfWindow, playhead.value + halfWindow)
    }
  }

  /** Set zoom level. Recomputes window width around the current center. */
  function setZoom(newZoom: number): void {
    const minZoom = 1.0
    const maxZoom = Math.max(context.days.length, 1) // 1 day = max zoom
    zoom.value = clamp(newZoom, minZoom, maxZoom)

    // Recompute window width: at zoom=1, window=full trip; at maxZoom, window=1 day
    const newDuration = tripDuration.value / zoom.value
    const center = (windowStart.value + windowEnd.value) / 2
    setWindow(center - newDuration / 2, center + newDuration / 2)
  }

  /** Toggle playback. */
  function togglePlay(): void {
    isPlaying.value = !isPlaying.value
  }

  /** Cycle playback speed: 1 -> 2 -> 4 -> 1 */
  function cycleSpeed(): void {
    const speeds: PlaybackSpeed[] = [1, 2, 4]
    const idx = speeds.indexOf(playbackSpeed.value)
    playbackSpeed.value = speeds[(idx + 1) % speeds.length]
  }

  /** Toggle follow-playhead mode. */
  function toggleFollow(): void {
    followPlayhead.value = !followPlayhead.value
  }

  /** Reset all viewport state (used when leaving trip view). */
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
    // Derived from context
    tripStart,
    tripEnd,
    tripDuration,
    // State (readonly computed — external mutation is silently rejected)
    window,
    windowStart: computed(() => windowStart.value),
    windowEnd: computed(() => windowEnd.value),
    windowDuration,
    playhead: computed(() => playhead.value),
    zoom: computed(() => zoom.value),
    isPlaying: computed(() => isPlaying.value),
    playbackSpeed: computed(() => playbackSpeed.value),
    followPlayhead: computed(() => followPlayhead.value),
    // Computed
    visibleDays,
    visibleItems,
    activeItem,
    // Actions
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
```

---

## Time Model

The viewport operates on **absolute timestamps** (ms since epoch) to support free-sliding windows that span partial days.

```
Trip: Day 1  |  Day 2  |  Day 3  |  Day 4  |  Day 5
      |.......|.........|.........|.........|.......|
      ^                                             ^
      tripStart (Day 1 00:00 UTC)                   tripEnd (Day 5 23:59:59.999 UTC)

Viewport Window:
              |=========|
              ^         ^
              windowStart  windowEnd

Playhead:           |
                    ^
                    playhead (absolute ms)
```

### Day-to-time mapping

- `PersistedDay.date` is an ISO date string (e.g. `"2026-04-01"`)
- Day start = `date + "T00:00:00Z"` as epoch ms
- Day end = day start + 86,400,000 - 1 ms
- Item times are relative: `time_start: "09:30"` = day start + 9.5 hours

### Viewport-to-items filtering

1. Find days whose `[dayStart, dayEnd]` overlaps `[windowStart, windowEnd]`
2. For each visible day, include items where:
   - `time_start` is `undefined` (always included if day is visible), OR
   - `itemTimeMs` falls within `[windowStart, windowEnd]`

---

## Data Flow

```
TripRepository.findWithEverything(slug)
        │
        v
  TripContextStore (fullTrip, days, items, itemsByDayId)
        │
        v
  TripViewportStore (window, playhead, zoom)
        │
        ├── visibleDays (computed: days overlapping window)
        ├── visibleItems (computed: items in visible days within window)
        ├── activeItem (computed: item closest to playhead)
        │
        v
  [F2.2 Timeline] [F2.4 List View] [F2.5 Route Layer]
```

---

## Testing Strategy

### Unit Tests (Vitest)

**`trip-context-store.test.ts`**:

- Load trip — success path (sets fullTrip, isLoaded = true)
- Load trip — not found (sets error)
- Load trip — reject during load (loading guard)
- Refresh — updates fullTrip without setting loading
- Refresh — no-op when no trip loaded
- Clear — resets all state
- `itemsByDayId` — correctly groups items by day_id

**`trip-viewport-store.test.ts`**:

- `initializeToFullTrip` — sets window to [tripStart, tripEnd], playhead to tripStart
- `setWindow` — clamps to trip bounds, swaps if start > end
- `slideWindow` — moves window, clamps at trip bounds while preserving width
- `setPlayhead` — clamps to trip bounds
- `advancePlayhead` — respects speed multiplier, stops at trip end
- `advancePlayhead` with followPlayhead — recenters window on playhead
- `setZoom` — recomputes window width around center
- `visibleDays` — filters correctly for partial day overlap
- `visibleItems` — includes items without time_start, excludes items outside window
- `activeItem` — finds closest item to playhead
- `togglePlay` / `cycleSpeed` / `toggleFollow` — state toggles
- `reset` — returns to initial state

### Test Setup Pattern

```typescript
import { setActivePinia, createPinia } from 'pinia'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { useTripViewportStore } from '@/domains/itinerary/stores/trip-viewport-store'

// Factory for test trips
function makeTestTrip(overrides?: Partial<FullTrip>): FullTrip {
  return {
    trip: { id: 'japan-2026', slug: 'japan-2026', ... },
    days: [
      { id: 'day-1', date: '2026-04-01', day_number: 1, ... },
      { id: 'day-2', date: '2026-04-02', day_number: 2, ... },
      ...
    ],
    items: [
      { id: 'item-1', day_id: 'day-1', time_start: '09:00', ... },
      { id: 'item-2', day_id: 'day-1', time_start: '12:00', ... },
      ...
    ],
    destinations: [],
    tags: [],
    ...overrides,
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
})
```

---

## File Manifest

| File                                                              | Action | Description              |
| :---------------------------------------------------------------- | :----- | :----------------------- |
| `src/domains/trip/stores/trip-context-store.ts`                   | Create | Trip context Pinia store |
| `src/domains/itinerary/stores/trip-viewport-store.ts`             | Create | Viewport Pinia store     |
| `tests/unit/domains/trip/stores/trip-context-store.test.ts`       | Create | Context store tests      |
| `tests/unit/domains/itinerary/stores/trip-viewport-store.test.ts` | Create | Viewport store tests     |

---

## Dependencies

- **Upstream**: `TripRepository.findWithEverything()`, `PersistedTrip`/`PersistedDay`/`PersistedItem` types
- **Downstream**: F2.2 (Timeline), F2.3 (Item CRUD), F2.4 (List View), F2.5 (Route Layer), F2.6 (Navigation)

No new packages required.

---

## Exit Criteria

- [ ] Both stores are implemented with full TypeScript types
- [ ] All unit tests pass (context store: 7+ tests, viewport store: 12+ tests)
- [ ] Viewport window manipulation (setWindow, slideWindow, setZoom) completes within 1ms
- [ ] Derived properties (visibleDays, visibleItems, activeItem) recompute reactively
- [ ] No direct SQL or repository imports in the viewport store (only reads from context store)
- [ ] Code coverage does not drop below 90% statement

---

_Authored by: Clault KiperS 4.6_
