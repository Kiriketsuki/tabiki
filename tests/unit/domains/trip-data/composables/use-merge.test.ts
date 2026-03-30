import { describe, it, expect } from 'vitest'
import type {
  MergePlan,
  DayConflict,
} from '@/domains/trip-data/types/import-types'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { Item } from '@/lib/trkip-format'
import { useMerge } from '@/domains/trip-data/composables/use-merge'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makePersistedItem(
  overrides: Partial<PersistedItem> & { id: string; name: string },
): PersistedItem {
  return {
    day_id: 'day-existing-1',
    type: 'activity',
    time_start: undefined,
    time_end: undefined,
    booked: false,
    ...overrides,
  } as PersistedItem
}

function makeIncomingItem(
  overrides: Partial<Item> & { id: string; name: string },
): Item {
  return {
    type: 'activity',
    booked: false,
    ...overrides,
  } as Item
}

const existingItem1 = makePersistedItem({
  id: 'e1',
  name: 'Morning Run',
  time_start: '07:00',
  time_end: '08:00',
})
const existingItem2 = makePersistedItem({
  id: 'e2',
  name: 'Breakfast',
  time_start: '08:30',
  time_end: '09:30',
})
const incomingItem1 = makeIncomingItem({
  id: 'i1',
  name: 'City Tour',
  time_start: '09:00',
  time_end: '12:00',
})
const incomingItem2 = makeIncomingItem({
  id: 'i2',
  name: 'Lunch',
  time_start: '12:00',
  time_end: '13:00',
})

const dayConflict: DayConflict = {
  date: '2026-04-02',
  existingDay: {
    id: 'day-existing-1',
    trip_id: 'trip-1',
    format_version: '1.0',
    date: '2026-04-02',
    day_number: 2,
    title: 'Day 2',
    body: '',
    sort_order: 1,
    created_at: '',
    updated_at: '',
  },
  incomingDay: {
    type: 'day',
    format_version: '1.0',
    trip: 'tokyo-trip',
    date: '2026-04-02',
    day_number: 2,
    items: [incomingItem1, incomingItem2],
    body: '',
  },
  existingItems: [existingItem1, existingItem2],
  incomingItems: [incomingItem1, incomingItem2],
}

const secondDayConflict: DayConflict = {
  date: '2026-04-03',
  existingDay: {
    id: 'day-existing-2',
    trip_id: 'trip-1',
    format_version: '1.0',
    date: '2026-04-03',
    day_number: 3,
    title: 'Day 3',
    body: '',
    sort_order: 2,
    created_at: '',
    updated_at: '',
  },
  incomingDay: {
    type: 'day',
    format_version: '1.0',
    trip: 'tokyo-trip',
    date: '2026-04-03',
    day_number: 3,
    items: [],
    body: '',
  },
  existingItems: [makePersistedItem({ id: 'e3', name: 'Museum Visit' })],
  incomingItems: [makeIncomingItem({ id: 'i3', name: 'Shrine Visit' })],
}

const MOCK_PLAN: MergePlan = {
  tripSlug: 'tokyo-trip',
  incoming: {
    trip: {
      type: 'trip',
      format_version: '1.0',
      name: 'Tokyo Trip',
      slug: 'tokyo-trip',
      start_date: '2026-04-01',
      end_date: '2026-04-10',
      home_currency: 'SGD',
      destinations: [],
      body: '',
    },
    days: [],
  },
  existing: {
    trip: {
      id: 'trip-1',
      slug: 'tokyo-trip',
      format_version: '1.0',
      name: 'Tokyo Trip',
      start_date: '2026-04-01',
      end_date: '2026-04-10',
      home_currency: 'SGD',
      status: 'planning',
      body: '',
      created_at: '',
      updated_at: '',
    },
    destinations: [],
    days: [],
    items: [],
    tags: [],
  },
  newDays: [],
  conflictingDays: [dayConflict, secondDayConflict],
  unchangedDays: [],
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useMerge', () => {
  // -------------------------------------------------------------------------
  // initFromPlan
  // -------------------------------------------------------------------------

  describe('initFromPlan', () => {
    it('sets all existing items to "keep"', () => {
      const { initFromPlan, isKept } = useMerge()
      initFromPlan(MOCK_PLAN)

      expect(isKept('e1')).toBe(true)
      expect(isKept('e2')).toBe(true)
    })

    it('sets all incoming items to "discard"', () => {
      const { initFromPlan, isKept } = useMerge()
      initFromPlan(MOCK_PLAN)

      expect(isKept('i1')).toBe(false)
      expect(isKept('i2')).toBe(false)
    })

    it('resets activeDayIndex to 0', () => {
      const { initFromPlan, activeDayIndex } = useMerge()
      initFromPlan(MOCK_PLAN)
      activeDayIndex.value = 1

      initFromPlan(MOCK_PLAN)

      expect(activeDayIndex.value).toBe(0)
    })

    it('initialises items from all conflicting days', () => {
      const { initFromPlan, isKept } = useMerge()
      initFromPlan(MOCK_PLAN)

      // second day's items
      expect(isKept('e3')).toBe(true)
      expect(isKept('i3')).toBe(false)
    })
  })

  // -------------------------------------------------------------------------
  // toggleItem
  // -------------------------------------------------------------------------

  describe('toggleItem', () => {
    it('flips a "keep" item to "discard"', () => {
      const { initFromPlan, toggleItem, isKept } = useMerge()
      initFromPlan(MOCK_PLAN)

      toggleItem('e1')

      expect(isKept('e1')).toBe(false)
    })

    it('flips a "discard" item to "keep"', () => {
      const { initFromPlan, toggleItem, isKept } = useMerge()
      initFromPlan(MOCK_PLAN)

      toggleItem('i1')

      expect(isKept('i1')).toBe(true)
    })

    it('does nothing for an unknown itemId', () => {
      const { initFromPlan, toggleItem, selectionMap } = useMerge()
      initFromPlan(MOCK_PLAN)
      const sizeBefore = selectionMap.value.size

      toggleItem('non-existent')

      expect(selectionMap.value.size).toBe(sizeBefore)
    })

    it('creates a new Map (does not mutate the existing reference)', () => {
      const { initFromPlan, toggleItem, selectionMap } = useMerge()
      initFromPlan(MOCK_PLAN)
      const mapBefore = selectionMap.value

      toggleItem('e1')

      expect(Object.is(selectionMap.value, mapBefore)).toBe(false)
    })
  })

  // -------------------------------------------------------------------------
  // keepYours
  // -------------------------------------------------------------------------

  describe('keepYours', () => {
    it('sets all existing items to "keep"', () => {
      const { initFromPlan, toggleItem, keepYours, isKept } = useMerge()
      initFromPlan(MOCK_PLAN)
      toggleItem('e1') // flip existing to discard
      toggleItem('i1') // flip incoming to keep

      keepYours()

      expect(isKept('e1')).toBe(true)
      expect(isKept('e2')).toBe(true)
    })

    it('sets all incoming items to "discard"', () => {
      const { initFromPlan, toggleItem, keepYours, isKept } = useMerge()
      initFromPlan(MOCK_PLAN)
      toggleItem('i1') // flip incoming to keep

      keepYours()

      expect(isKept('i1')).toBe(false)
      expect(isKept('i2')).toBe(false)
    })
  })

  // -------------------------------------------------------------------------
  // takeIncoming
  // -------------------------------------------------------------------------

  describe('takeIncoming', () => {
    it('sets all incoming items to "keep"', () => {
      const { initFromPlan, takeIncoming, isKept } = useMerge()
      initFromPlan(MOCK_PLAN)

      takeIncoming()

      expect(isKept('i1')).toBe(true)
      expect(isKept('i2')).toBe(true)
    })

    it('sets all existing items to "discard"', () => {
      const { initFromPlan, takeIncoming, isKept } = useMerge()
      initFromPlan(MOCK_PLAN)

      takeIncoming()

      expect(isKept('e1')).toBe(false)
      expect(isKept('e2')).toBe(false)
    })
  })

  // -------------------------------------------------------------------------
  // keepBoth
  // -------------------------------------------------------------------------

  describe('keepBoth', () => {
    it('sets all items (existing and incoming) to "keep"', () => {
      const { initFromPlan, keepBoth, isKept } = useMerge()
      initFromPlan(MOCK_PLAN)

      keepBoth()

      expect(isKept('e1')).toBe(true)
      expect(isKept('e2')).toBe(true)
      expect(isKept('i1')).toBe(true)
      expect(isKept('i2')).toBe(true)
    })
  })

  // -------------------------------------------------------------------------
  // resetSelections
  // -------------------------------------------------------------------------

  describe('resetSelections', () => {
    it('restores defaults: existing=keep, incoming=discard', () => {
      const { initFromPlan, keepBoth, resetSelections, isKept } = useMerge()
      initFromPlan(MOCK_PLAN)
      keepBoth() // put everything to keep

      resetSelections()

      expect(isKept('e1')).toBe(true)
      expect(isKept('e2')).toBe(true)
      expect(isKept('i1')).toBe(false)
      expect(isKept('i2')).toBe(false)
    })
  })

  // -------------------------------------------------------------------------
  // nextDay / prevDay navigation
  // -------------------------------------------------------------------------

  describe('nextDay and prevDay', () => {
    it('nextDay increments activeDayIndex', () => {
      const { initFromPlan, nextDay, activeDayIndex } = useMerge()
      initFromPlan(MOCK_PLAN)

      nextDay()

      expect(activeDayIndex.value).toBe(1)
    })

    it('nextDay does not exceed the last index', () => {
      const { initFromPlan, nextDay, activeDayIndex } = useMerge()
      initFromPlan(MOCK_PLAN)

      nextDay()
      nextDay() // try to go past index 1 (last)

      expect(activeDayIndex.value).toBe(1)
    })

    it('prevDay decrements activeDayIndex', () => {
      const { initFromPlan, nextDay, prevDay, activeDayIndex } = useMerge()
      initFromPlan(MOCK_PLAN)
      nextDay()

      prevDay()

      expect(activeDayIndex.value).toBe(0)
    })

    it('prevDay does not go below 0', () => {
      const { initFromPlan, prevDay, activeDayIndex } = useMerge()
      initFromPlan(MOCK_PLAN)

      prevDay()

      expect(activeDayIndex.value).toBe(0)
    })
  })

  // -------------------------------------------------------------------------
  // isKept
  // -------------------------------------------------------------------------

  describe('isKept', () => {
    it('returns true for a kept item', () => {
      const { initFromPlan, isKept } = useMerge()
      initFromPlan(MOCK_PLAN)

      expect(isKept('e1')).toBe(true)
    })

    it('returns false for a discarded item', () => {
      const { initFromPlan, isKept } = useMerge()
      initFromPlan(MOCK_PLAN)

      expect(isKept('i1')).toBe(false)
    })

    it('returns false for an unknown id', () => {
      const { initFromPlan, isKept } = useMerge()
      initFromPlan(MOCK_PLAN)

      expect(isKept('unknown')).toBe(false)
    })
  })

  // -------------------------------------------------------------------------
  // getOverlaps
  // -------------------------------------------------------------------------

  describe('getOverlaps', () => {
    it('detects time overlap between two kept items', () => {
      // existingItem2: 08:30-09:30, incomingItem1: 09:00-12:00 → overlap 09:00-09:30
      const { initFromPlan, toggleItem, getOverlaps } = useMerge()
      initFromPlan(MOCK_PLAN)

      // Keep both e2 (08:30-09:30) and i1 (09:00-12:00)
      toggleItem('i1') // flip i1 from discard to keep

      const overlaps = getOverlaps()

      expect(overlaps.length).toBeGreaterThan(0)
      const overlap =
        overlaps.find(
          (o) => o.itemA === 'Breakfast' && o.itemB === 'City Tour',
        ) ??
        overlaps.find((o) => o.itemA === 'City Tour' && o.itemB === 'Breakfast')
      expect(overlap).toBeDefined()
      expect(overlap?.overlapStart).toBe('09:00')
      expect(overlap?.overlapEnd).toBe('09:30')
    })

    it('returns no overlaps when items do not intersect in time', () => {
      // existingItem1: 07:00-08:00, existingItem2: 08:30-09:30 — no overlap
      const { initFromPlan, getOverlaps } = useMerge()
      initFromPlan(MOCK_PLAN)

      // By default only existing items are kept; they do not overlap
      const overlaps = getOverlaps()

      expect(overlaps).toHaveLength(0)
    })

    it('does not count overlap for a discarded item', () => {
      // incomingItem1 (09:00-12:00) would overlap existingItem2 but it's discarded
      const { initFromPlan, getOverlaps } = useMerge()
      initFromPlan(MOCK_PLAN)

      // i1 is discard by default
      const overlaps = getOverlaps()

      const involvingi1 = overlaps.filter(
        (o) => o.itemA === 'City Tour' || o.itemB === 'City Tour',
      )
      expect(involvingi1).toHaveLength(0)
    })

    it('returns empty array before initFromPlan', () => {
      const { getOverlaps } = useMerge()
      expect(getOverlaps()).toHaveLength(0)
    })
  })

  // -------------------------------------------------------------------------
  // buildResolutions
  // -------------------------------------------------------------------------

  describe('buildResolutions', () => {
    it('returns "keep-existing" when all existing kept and all incoming discarded', () => {
      const { initFromPlan, buildResolutions } = useMerge()
      initFromPlan(MOCK_PLAN)
      // Default: existing=keep, incoming=discard

      const resolutions = buildResolutions()

      expect(resolutions.get('2026-04-02')).toBe('keep-existing')
    })

    it('returns "take-incoming" when all incoming kept and all existing discarded', () => {
      const { initFromPlan, takeIncoming, buildResolutions } = useMerge()
      initFromPlan(MOCK_PLAN)

      takeIncoming()
      const resolutions = buildResolutions()

      expect(resolutions.get('2026-04-02')).toBe('take-incoming')
    })

    it('returns cherryPick object for mixed selections', () => {
      const { initFromPlan, toggleItem, buildResolutions } = useMerge()
      initFromPlan(MOCK_PLAN)

      // Keep e1, e2, and also i1 (cherry-pick)
      toggleItem('i1')
      const resolutions = buildResolutions()

      const resolution = resolutions.get('2026-04-02')
      expect(typeof resolution).toBe('object')
      expect(resolution).toHaveProperty('cherryPick')
      const cherryPick = (resolution as { cherryPick: string[] }).cherryPick
      expect(cherryPick).toContain('e1')
      expect(cherryPick).toContain('e2')
      expect(cherryPick).toContain('i1')
      expect(cherryPick).not.toContain('i2')
    })

    it('returns empty Map before initFromPlan', () => {
      const { buildResolutions } = useMerge()
      expect(buildResolutions().size).toBe(0)
    })

    it('builds resolutions for all conflicting days', () => {
      const { initFromPlan, buildResolutions } = useMerge()
      initFromPlan(MOCK_PLAN)

      const resolutions = buildResolutions()

      expect(resolutions.has('2026-04-02')).toBe(true)
      expect(resolutions.has('2026-04-03')).toBe(true)
    })
  })
})
