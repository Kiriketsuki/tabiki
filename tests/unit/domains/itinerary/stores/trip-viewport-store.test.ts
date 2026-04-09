import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import {
  useTripViewportStore,
  dayStartMs,
  dayEndMs,
  itemTimeToMs,
} from '@/domains/itinerary/stores/trip-viewport-store'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeFullTrip(overrides?: Partial<FullTrip>): FullTrip {
  return {
    trip: {
      id: 'japan-2026',
      slug: 'japan-2026',
      format_version: '1.0',
      name: 'Japan 2026',
      start_date: '2026-04-01',
      end_date: '2026-04-05',
      home_currency: 'JPY',
      status: 'planning',
      body: '',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    },
    destinations: [],
    days: [
      {
        id: 'day-1',
        trip_id: 'japan-2026',
        format_version: '1.0',
        date: '2026-04-01',
        day_number: 1,
        body: '',
      },
      {
        id: 'day-2',
        trip_id: 'japan-2026',
        format_version: '1.0',
        date: '2026-04-02',
        day_number: 2,
        body: '',
      },
      {
        id: 'day-3',
        trip_id: 'japan-2026',
        format_version: '1.0',
        date: '2026-04-03',
        day_number: 3,
        body: '',
      },
      {
        id: 'day-4',
        trip_id: 'japan-2026',
        format_version: '1.0',
        date: '2026-04-04',
        day_number: 4,
        body: '',
      },
      {
        id: 'day-5',
        trip_id: 'japan-2026',
        format_version: '1.0',
        date: '2026-04-05',
        day_number: 5,
        body: '',
      },
    ],
    items: [
      {
        id: 'item-1',
        day_id: 'day-1',
        type: 'activity',
        name: 'Tokyo Tower',
        time_start: '09:00',
        sort_order: 0,
      },
      {
        id: 'item-2',
        day_id: 'day-1',
        type: 'meal',
        name: 'Lunch',
        time_start: '12:00',
        sort_order: 1,
      },
      {
        id: 'item-3',
        day_id: 'day-2',
        type: 'activity',
        name: 'Shibuya',
        time_start: '10:00',
        sort_order: 0,
      },
      {
        id: 'item-4',
        day_id: 'day-3',
        type: 'activity',
        name: 'Fushimi Inari',
        time_start: '09:00',
        sort_order: 0,
      },
      {
        id: 'item-5',
        day_id: 'day-3',
        type: 'meal',
        name: 'Kyoto Lunch',
        time_start: '13:00',
        sort_order: 1,
      },
      {
        id: 'item-6',
        day_id: 'day-4',
        type: 'stay',
        name: 'Hotel Osaka',
        sort_order: 0,
      }, // no time_start
      {
        id: 'item-7',
        day_id: 'day-5',
        type: 'transport',
        name: 'Flight Home',
        time_start: '18:00',
        sort_order: 0,
      },
    ],
    tags: [],
    ...overrides,
  }
}

/** Helper: load trip into context store, return viewport store. */
async function setupStores(tripOverrides?: Partial<FullTrip>) {
  const context = useTripContextStore()
  const trip = makeFullTrip(tripOverrides)
  await context.loadTrip('japan-2026', vi.fn().mockResolvedValue(trip))
  const viewport = useTripViewportStore()
  return { context, viewport, trip }
}

// Constants for date math
const DAY_MS = 86_400_000
const DAY1_START = new Date('2026-04-01T00:00:00Z').getTime()
const DAY5_END = new Date('2026-04-05T00:00:00Z').getTime() + DAY_MS - 1

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('helper functions', () => {
  it('dayStartMs returns midnight UTC for a day', () => {
    const day = {
      id: 'd',
      trip_id: 't',
      format_version: '1.0',
      date: '2026-04-01',
      day_number: 1,
      body: '',
    }
    expect(dayStartMs(day)).toBe(new Date('2026-04-01T00:00:00Z').getTime())
  })

  it('dayEndMs returns 23:59:59.999 UTC', () => {
    const day = {
      id: 'd',
      trip_id: 't',
      format_version: '1.0',
      date: '2026-04-01',
      day_number: 1,
      body: '',
    }
    expect(dayEndMs(day)).toBe(
      new Date('2026-04-01T00:00:00Z').getTime() + DAY_MS - 1,
    )
  })

  it('itemTimeToMs converts HH:MM to epoch ms', () => {
    const ms = itemTimeToMs('2026-04-01', '09:30')
    const expected =
      new Date('2026-04-01T00:00:00Z').getTime() + 9.5 * 3_600_000
    expect(ms).toBe(expected)
  })

  it('itemTimeToMs returns null for undefined time', () => {
    expect(itemTimeToMs('2026-04-01', undefined)).toBeNull()
  })

  it('itemTimeToMs handles HH:MM:SS format', () => {
    const ms = itemTimeToMs('2026-04-01', '09:30:45')
    const expected =
      new Date('2026-04-01T00:00:00Z').getTime() + 9.5 * 3_600_000 + 45_000
    expect(ms).toBe(expected)
  })
})

describe('useTripViewportStore — initial state', () => {
  it('starts with zeroed state before trip is loaded', () => {
    const viewport = useTripViewportStore()

    expect(viewport.tripStart).toBe(0)
    expect(viewport.tripEnd).toBe(0)
    expect(viewport.windowStart).toBe(0)
    expect(viewport.windowEnd).toBe(0)
    expect(viewport.playhead).toBe(0)
    expect(viewport.zoom).toBe(1.0)
    expect(viewport.isPlaying).toBe(false)
    expect(viewport.playbackSpeed).toBe(1)
    expect(viewport.followPlayhead).toBe(true)
  })
})

describe('useTripViewportStore — trip bounds', () => {
  it('derives tripStart and tripEnd from context days', async () => {
    const { viewport } = await setupStores()

    expect(viewport.tripStart).toBe(DAY1_START)
    expect(viewport.tripEnd).toBe(DAY5_END)
    expect(viewport.tripDuration).toBe(DAY5_END - DAY1_START)
  })
})

describe('useTripViewportStore — initializeToFullTrip', () => {
  it('sets window to full trip, playhead to start', async () => {
    const { viewport } = await setupStores()

    viewport.initializeToFullTrip()

    expect(viewport.window).toEqual({ start: DAY1_START, end: DAY5_END })
    expect(viewport.windowStart).toBe(DAY1_START)
    expect(viewport.windowEnd).toBe(DAY5_END)
    expect(viewport.playhead).toBe(DAY1_START)
    expect(viewport.zoom).toBe(1.0)
    expect(viewport.isPlaying).toBe(false)
  })
})

describe('useTripViewportStore — setWindow', () => {
  it('sets window to arbitrary range', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()

    const day3Start = DAY1_START + 2 * DAY_MS
    const day5Start = DAY1_START + 4 * DAY_MS
    viewport.setWindow(day3Start, day5Start)

    expect(viewport.windowStart).toBe(day3Start)
    expect(viewport.windowEnd).toBe(day5Start)
  })

  it('clamps to trip bounds', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()

    viewport.setWindow(DAY1_START - 1_000_000, DAY5_END + 1_000_000)

    expect(viewport.windowStart).toBe(DAY1_START)
    expect(viewport.windowEnd).toBe(DAY5_END)
  })

  it('swaps start and end if start > end', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()

    const day3Start = DAY1_START + 2 * DAY_MS
    viewport.setWindow(day3Start, DAY1_START)

    expect(viewport.windowStart).toBe(DAY1_START)
    expect(viewport.windowEnd).toBe(day3Start)
  })
})

describe('useTripViewportStore — slideWindow', () => {
  it('moves window by delta while preserving width', async () => {
    const { viewport } = await setupStores()
    const day1Start = DAY1_START
    const day3End = DAY1_START + 3 * DAY_MS - 1

    // Window covers Day 1-3
    viewport.setWindow(day1Start, day3End)
    const width = viewport.windowDuration

    viewport.slideWindow(DAY_MS) // slide right 1 day

    expect(viewport.windowDuration).toBe(width)
    expect(viewport.windowStart).toBe(day1Start + DAY_MS)
  })

  it('clamps at right edge while preserving window width', async () => {
    const { viewport } = await setupStores()
    // Narrow window to 2 days
    const day1Start = DAY1_START
    viewport.setWindow(day1Start, day1Start + 2 * DAY_MS)
    const width = viewport.windowDuration

    // Try to slide way past the end
    viewport.slideWindow(100 * DAY_MS)

    expect(viewport.windowEnd).toBeLessThanOrEqual(DAY5_END)
    expect(viewport.windowDuration).toBe(width)
  })

  it('clamps at left edge while preserving window width', async () => {
    const { viewport } = await setupStores()
    // Narrow window to 2 days starting at day 3
    const day3Start = DAY1_START + 2 * DAY_MS
    viewport.setWindow(day3Start, day3Start + 2 * DAY_MS)
    const width = viewport.windowDuration

    viewport.slideWindow(-100 * DAY_MS)

    expect(viewport.windowStart).toBeGreaterThanOrEqual(DAY1_START)
    expect(viewport.windowDuration).toBe(width)
  })

  it('pins to full trip when window duration >= trip duration', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()

    // Full-width window — slide should be a no-op
    viewport.slideWindow(DAY_MS)

    expect(viewport.windowStart).toBe(DAY1_START)
    expect(viewport.windowEnd).toBe(DAY5_END)
  })
})

describe('useTripViewportStore — setPlayhead', () => {
  it('sets playhead to given position', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()

    const midpoint = (DAY1_START + DAY5_END) / 2
    viewport.setPlayhead(midpoint)

    expect(viewport.playhead).toBe(midpoint)
  })

  it('clamps playhead to trip bounds', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()

    viewport.setPlayhead(DAY5_END + 1_000_000)
    expect(viewport.playhead).toBe(DAY5_END)

    viewport.setPlayhead(DAY1_START - 1_000_000)
    expect(viewport.playhead).toBe(DAY1_START)
  })
})

describe('useTripViewportStore — advancePlayhead', () => {
  it('advances playhead by delta * speed', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()

    const delta = 1000 // 1 second
    viewport.advancePlayhead(delta)

    expect(viewport.playhead).toBe(DAY1_START + delta)
  })

  it('respects playback speed multiplier', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()
    viewport.cycleSpeed() // 1 -> 1.5

    const delta = 1000
    viewport.advancePlayhead(delta)

    expect(viewport.playhead).toBe(DAY1_START + delta * 1.5)
  })

  it('stops playback at trip end', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()
    viewport.togglePlay() // start playing
    expect(viewport.isPlaying).toBe(true)

    // Advance past the end
    viewport.advancePlayhead(10 * DAY_MS * 1000)

    expect(viewport.playhead).toBe(DAY5_END)
    expect(viewport.isPlaying).toBe(false)
  })

  it('recenters window on playhead when followPlayhead is enabled', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()

    // Narrow window to 1 day width
    viewport.setWindow(DAY1_START, DAY1_START + DAY_MS)

    // followPlayhead is true by default
    viewport.setPlayhead(DAY1_START)
    viewport.advancePlayhead(2.5 * DAY_MS)

    // Window should now be centered around the playhead
    const windowCenter = (viewport.windowStart + viewport.windowEnd) / 2
    expect(Math.abs(windowCenter - viewport.playhead)).toBeLessThan(DAY_MS)
  })
})

describe('useTripViewportStore — setZoom', () => {
  it('zooming in narrows the window', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()
    const initialDuration = viewport.windowDuration

    viewport.setZoom(2.0)

    expect(viewport.windowDuration).toBeLessThan(initialDuration)
    expect(viewport.zoom).toBe(2.0)
  })

  it('clamps zoom to [1, numDays]', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()

    viewport.setZoom(0.5) // below minimum
    expect(viewport.zoom).toBe(1.0)

    viewport.setZoom(100) // above maximum (5 days = max zoom of 5)
    expect(viewport.zoom).toBe(5)
  })

  it('zoom centers around current window center', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()

    const centerBefore = (viewport.windowStart + viewport.windowEnd) / 2
    viewport.setZoom(2.0)
    const centerAfter = (viewport.windowStart + viewport.windowEnd) / 2

    // Center should stay approximately the same
    expect(Math.abs(centerAfter - centerBefore)).toBeLessThan(DAY_MS)
  })
})

describe('useTripViewportStore — visibleDays', () => {
  it('includes all days when window is full trip', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()

    expect(viewport.visibleDays).toHaveLength(5)
  })

  it('filters to days overlapping the window', async () => {
    const { viewport } = await setupStores()
    const day3Start = DAY1_START + 2 * DAY_MS
    const day5Start = DAY1_START + 4 * DAY_MS
    viewport.setWindow(day3Start, day5Start)

    const visibleDayNumbers = viewport.visibleDays.map((d) => d.day_number)
    expect(visibleDayNumbers).toEqual([3, 4, 5])
  })

  it('includes partially overlapping days', async () => {
    const { viewport } = await setupStores()
    // Window covers afternoon of Day 2 through morning of Day 4
    const halfDay2 = DAY1_START + 1.5 * DAY_MS
    const halfDay4 = DAY1_START + 3.5 * DAY_MS
    viewport.setWindow(halfDay2, halfDay4)

    const visibleDayNumbers = viewport.visibleDays.map((d) => d.day_number)
    expect(visibleDayNumbers).toEqual([2, 3, 4])
  })
})

describe('useTripViewportStore — visibleItems', () => {
  it('includes all items when window is full trip', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()

    expect(viewport.visibleItems).toHaveLength(7)
  })

  it('filters items to viewport window', async () => {
    const { viewport } = await setupStores()
    // Window covers only Day 1
    viewport.setWindow(DAY1_START, DAY1_START + DAY_MS - 1)

    const names = viewport.visibleItems.map((i) => i.name)
    expect(names).toContain('Tokyo Tower')
    expect(names).toContain('Lunch')
    expect(names).not.toContain('Shibuya')
    expect(names).not.toContain('Fushimi Inari')
  })

  it('includes items without time_start if their day is visible', async () => {
    const { viewport } = await setupStores()
    // Day 4 has "Hotel Osaka" with no time_start
    const day4Start = DAY1_START + 3 * DAY_MS
    const day4End = day4Start + DAY_MS - 1
    viewport.setWindow(day4Start, day4End)

    const names = viewport.visibleItems.map((i) => i.name)
    expect(names).toContain('Hotel Osaka')
  })
})

describe('useTripViewportStore — activeItem', () => {
  it('finds the item closest to playhead', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()

    // Set playhead to Day 1 at 11:00 — between Tokyo Tower (09:00) and Lunch (12:00)
    const day1_11am = DAY1_START + 11 * 3_600_000
    viewport.setPlayhead(day1_11am)

    // 11:00 is 2h from 09:00 and 1h from 12:00, so Lunch is closer
    expect(viewport.activeItem?.name).toBe('Lunch')
  })

  it('returns null when no items have time_start', async () => {
    const { viewport } = await setupStores({
      items: [
        {
          id: 'item-6',
          day_id: 'day-4',
          type: 'stay',
          name: 'Hotel',
          sort_order: 0,
        },
      ],
    })
    viewport.initializeToFullTrip()

    expect(viewport.activeItem).toBeNull()
  })

  it('returns null when no trip is loaded', () => {
    const viewport = useTripViewportStore()
    expect(viewport.activeItem).toBeNull()
  })
})

describe('useTripViewportStore — toggles', () => {
  it('togglePlay flips isPlaying', async () => {
    const { viewport } = await setupStores()

    expect(viewport.isPlaying).toBe(false)
    viewport.togglePlay()
    expect(viewport.isPlaying).toBe(true)
    viewport.togglePlay()
    expect(viewport.isPlaying).toBe(false)
  })

  it('cycleSpeed cycles 1 -> 1.5 -> 2 -> 0.5 -> 1', async () => {
    const { viewport } = await setupStores()

    expect(viewport.playbackSpeed).toBe(1)
    viewport.cycleSpeed()
    expect(viewport.playbackSpeed).toBe(1.5)
    viewport.cycleSpeed()
    expect(viewport.playbackSpeed).toBe(2)
    viewport.cycleSpeed()
    expect(viewport.playbackSpeed).toBe(0.5)
    viewport.cycleSpeed()
    expect(viewport.playbackSpeed).toBe(1)
  })

  it('toggleFollow flips followPlayhead', async () => {
    const { viewport } = await setupStores()

    expect(viewport.followPlayhead).toBe(true)
    viewport.toggleFollow()
    expect(viewport.followPlayhead).toBe(false)
  })
})

describe('useTripViewportStore — readonly state surface', () => {
  it('mutable refs cannot be written externally', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()

    const snap = {
      windowStart: viewport.windowStart,
      windowEnd: viewport.windowEnd,
      playhead: viewport.playhead,
      zoom: viewport.zoom,
      isPlaying: viewport.isPlaying,
      playbackSpeed: viewport.playbackSpeed,
      followPlayhead: viewport.followPlayhead,
    }

    // Attempt direct external mutation — should be a no-op or throw
    const v = viewport as unknown as Record<string, unknown>
    try {
      v.windowStart = snap.windowEnd + 1_000_000
    } catch {
      /* ignored */
    }
    try {
      v.windowEnd = snap.windowStart - 1_000_000
    } catch {
      /* ignored */
    }
    try {
      v.playhead = -999
    } catch {
      /* ignored */
    }
    try {
      v.zoom = 999
    } catch {
      /* ignored */
    }
    try {
      v.isPlaying = !snap.isPlaying
    } catch {
      /* ignored */
    }
    try {
      v.playbackSpeed = 999
    } catch {
      /* ignored */
    }
    try {
      v.followPlayhead = !snap.followPlayhead
    } catch {
      /* ignored */
    }

    expect(viewport.windowStart).toBe(snap.windowStart)
    expect(viewport.windowEnd).toBe(snap.windowEnd)
    expect(viewport.playhead).toBe(snap.playhead)
    expect(viewport.zoom).toBe(snap.zoom)
    expect(viewport.isPlaying).toBe(snap.isPlaying)
    expect(viewport.playbackSpeed).toBe(snap.playbackSpeed)
    expect(viewport.followPlayhead).toBe(snap.followPlayhead)
  })
})

describe('useTripViewportStore — reset', () => {
  it('returns all state to initial values', async () => {
    const { viewport } = await setupStores()
    viewport.initializeToFullTrip()
    viewport.setZoom(3.0)
    viewport.togglePlay()
    viewport.cycleSpeed()

    viewport.reset()

    expect(viewport.windowStart).toBe(0)
    expect(viewport.windowEnd).toBe(0)
    expect(viewport.playhead).toBe(0)
    expect(viewport.zoom).toBe(1.0)
    expect(viewport.isPlaying).toBe(false)
    expect(viewport.playbackSpeed).toBe(1)
    expect(viewport.followPlayhead).toBe(true)
  })
})
