import { describe, it, expect, vi, beforeEach } from 'vitest'

let nanoidCounter = 0
vi.mock('@/lib/trkip-format/ids/generate-id', async () => {
  const actual = await vi.importActual<
    typeof import('@/lib/trkip-format/ids/generate-id')
  >('@/lib/trkip-format/ids/generate-id')
  return {
    ...actual,
    generateNanoid: () => `nano${String(++nanoidCounter).padStart(3, '0')}`,
  }
})

// Import after mock registration so the mock is active
import {
  computeMergePlan,
  applyMergePlan,
} from '@/domains/trip-data/services/merge-service'
import type { Trip, Day, Item, TripFolder } from '@/lib/trkip-format'
import type {
  FullTrip,
  PersistedTrip,
  PersistedDay,
  PersistedDestination,
} from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { DayResolution } from '@/domains/trip-data/types/import-types'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'

// ---------------------------------------------------------------------------
// Fixture helpers (mirrors merge-service.test.ts)
// ---------------------------------------------------------------------------

function makeTrip(overrides?: Partial<Trip>): Trip {
  return {
    type: 'trip',
    format_version: '1.0',
    name: 'Japan 2026',
    slug: 'japan-2026',
    start_date: '2026-04-01',
    end_date: '2026-04-05',
    home_currency: 'JPY',
    destinations: [{ name: 'Tokyo', lat: 35.6762, lng: 139.6503 }],
    body: '',
    ...overrides,
  }
}

function makeDay(overrides?: Partial<Day>): Day {
  return {
    type: 'day',
    format_version: '1.0',
    trip: 'japan-2026',
    date: '2026-04-01',
    day_number: 1,
    items: [],
    body: '',
    ...overrides,
  }
}

function makeItem(overrides?: Partial<Item>): Item {
  return {
    id: 'item-1',
    type: 'activity',
    name: 'Visit Shinjuku',
    ...overrides,
  }
}

function makePersistedTrip(overrides?: Partial<PersistedTrip>): PersistedTrip {
  return {
    id: 'japan-2026',
    slug: 'japan-2026',
    format_version: '1.0',
    name: 'Japan 2026',
    start_date: '2026-04-01',
    end_date: '2026-04-05',
    home_currency: 'JPY',
    status: 'planning',
    body: '',
    created_at: '2026-03-01T00:00:00.000Z',
    updated_at: '2026-03-01T00:00:00.000Z',
    ...overrides,
  }
}

function makePersistedDay(overrides?: Partial<PersistedDay>): PersistedDay {
  return {
    id: 'japan-2026/2026-04-01-abc',
    trip_id: 'japan-2026',
    format_version: '1.0',
    date: '2026-04-01',
    day_number: 1,
    body: '',
    ...overrides,
  }
}

function makePersistedItem(overrides?: Partial<PersistedItem>): PersistedItem {
  return {
    id: 'item-1',
    day_id: 'japan-2026/2026-04-01-abc',
    type: 'activity',
    name: 'Visit Shinjuku',
    sort_order: 0,
    ...overrides,
  }
}

function makePersistedDestination(
  overrides?: Partial<PersistedDestination>,
): PersistedDestination {
  return {
    id: 'dest-1',
    trip_id: 'japan-2026',
    name: 'Tokyo',
    lat: 35.6762,
    lng: 139.6503,
    sort_order: 0,
    ...overrides,
  }
}

function makeFullTrip(overrides?: Partial<FullTrip>): FullTrip {
  return {
    trip: makePersistedTrip(),
    destinations: [makePersistedDestination()],
    days: [],
    items: [],
    tags: [],
    ...overrides,
  }
}

function makeTripFolder(overrides?: Partial<TripFolder>): TripFolder {
  return {
    trip: makeTrip(),
    days: [],
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Merge integration — computeMergePlan + applyMergePlan full flows', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  // -------------------------------------------------------------------------
  // 1. Merge with all new days
  // -------------------------------------------------------------------------

  it('merge with all new days — computeMergePlan finds no conflicts, applyMergePlan inserts both days', async () => {
    const existing = makeFullTrip({ days: [], items: [] })
    const incoming = makeTripFolder({
      days: [
        makeDay({ date: '2026-04-03', day_number: 3 }),
        makeDay({ date: '2026-04-04', day_number: 4 }),
      ],
    })

    const plan = computeMergePlan(incoming, existing)

    // Plan assertions
    expect(plan.newDays).toHaveLength(2)
    expect(plan.conflictingDays).toHaveLength(0)
    expect(plan.unchangedDays).toHaveLength(0)
    expect(plan.newDays.map((d) => d.date)).toEqual([
      '2026-04-03',
      '2026-04-04',
    ])

    // Apply and verify INSERT statements
    const resolutions = new Map<string, DayResolution>()
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]

    const dayInserts = statements.filter((s) =>
      s.sql.startsWith('INSERT INTO days'),
    )
    expect(dayInserts).toHaveLength(2)
  })

  // -------------------------------------------------------------------------
  // 2. Merge with unchanged days
  // -------------------------------------------------------------------------

  it('merge with unchanged day — computeMergePlan buckets to unchangedDays, applyMergePlan emits no day DELETE/INSERT', async () => {
    const dayId = 'japan-2026/2026-04-01-abc'
    const existing = makeFullTrip({
      days: [
        makePersistedDay({
          id: dayId,
          date: '2026-04-01',
          day_number: 1,
          body: 'Exploring Shinjuku',
        }),
      ],
      items: [
        makePersistedItem({
          id: 'item-temple',
          day_id: dayId,
          name: 'Senso-ji Temple',
        }),
      ],
    })
    const incoming = makeTripFolder({
      days: [
        makeDay({
          date: '2026-04-01',
          day_number: 1,
          body: 'Exploring Shinjuku',
          items: [makeItem({ id: 'item-temple', name: 'Senso-ji Temple' })],
        }),
      ],
    })

    const plan = computeMergePlan(incoming, existing)

    // Plan assertions
    expect(plan.unchangedDays).toHaveLength(1)
    expect(plan.unchangedDays[0]).toBe('2026-04-01')
    expect(plan.newDays).toHaveLength(0)
    expect(plan.conflictingDays).toHaveLength(0)

    // Apply and verify no DELETE/INSERT for this day
    const resolutions = new Map<string, DayResolution>()
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]

    const dayDeletes = statements.filter(
      (s) => s.sql === 'DELETE FROM days WHERE id = ?',
    )
    const dayInserts = statements.filter((s) =>
      s.sql.startsWith('INSERT INTO days'),
    )
    expect(dayDeletes).toHaveLength(0)
    expect(dayInserts).toHaveLength(0)
  })

  // -------------------------------------------------------------------------
  // 3. Merge with keep-existing resolution
  // -------------------------------------------------------------------------

  it('keep-existing resolution — conflicting day produces no statements for that day', async () => {
    const dayId = 'japan-2026/2026-04-01-abc'
    const existing = makeFullTrip({
      days: [
        makePersistedDay({ id: dayId, date: '2026-04-01', body: 'Original' }),
      ],
      items: [],
    })
    const incoming = makeTripFolder({
      days: [makeDay({ date: '2026-04-01', body: 'Modified' })],
    })

    const plan = computeMergePlan(incoming, existing)
    expect(plan.conflictingDays).toHaveLength(1)
    expect(plan.conflictingDays[0].date).toBe('2026-04-01')

    const resolutions = new Map<string, DayResolution>([
      ['2026-04-01', 'keep-existing'],
    ])
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]

    // No DELETE or INSERT for days table due to this conflict
    const dayDeletes = statements.filter(
      (s) => s.sql === 'DELETE FROM days WHERE id = ?' && s.params[0] === dayId,
    )
    const dayInserts = statements.filter((s) =>
      s.sql.startsWith('INSERT INTO days'),
    )
    expect(dayDeletes).toHaveLength(0)
    expect(dayInserts).toHaveLength(0)
  })

  // -------------------------------------------------------------------------
  // 4. Merge with take-incoming resolution
  // -------------------------------------------------------------------------

  it('take-incoming resolution — existing day and items deleted, incoming day and items inserted', async () => {
    const dayId = 'japan-2026/2026-04-01-abc'
    const existing = makeFullTrip({
      days: [
        makePersistedDay({ id: dayId, date: '2026-04-01', body: 'Original' }),
      ],
      items: [
        makePersistedItem({
          id: 'old-item',
          day_id: dayId,
          name: 'Old Activity',
        }),
      ],
    })
    const incoming = makeTripFolder({
      days: [
        makeDay({
          date: '2026-04-01',
          body: 'Modified',
          items: [makeItem({ id: 'new-item', name: 'New Activity' })],
        }),
      ],
    })

    const plan = computeMergePlan(incoming, existing)
    expect(plan.conflictingDays).toHaveLength(1)

    const resolutions = new Map<string, DayResolution>([
      ['2026-04-01', 'take-incoming'],
    ])
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]
    const sqls = statements.map((s) => s.sql)

    // DELETE items for existing day must come before DELETE day
    const deleteItemsIdx = sqls.findIndex(
      (s) =>
        s === 'DELETE FROM items WHERE day_id = ?' &&
        statements[sqls.indexOf(s)].params[0] === dayId,
    )
    const deleteDayIdx = sqls.findIndex(
      (s) =>
        s === 'DELETE FROM days WHERE id = ?' &&
        statements[sqls.indexOf(s)].params[0] === dayId,
    )
    expect(deleteItemsIdx).toBeGreaterThanOrEqual(0)
    expect(deleteDayIdx).toBeGreaterThan(deleteItemsIdx)

    // New day and new item must be inserted
    expect(sqls.some((s) => s.startsWith('INSERT INTO days'))).toBe(true)
    expect(sqls.some((s) => s.startsWith('INSERT INTO items'))).toBe(true)
  })

  // -------------------------------------------------------------------------
  // 5. Merge with cherry-pick resolution
  // -------------------------------------------------------------------------

  it('cherry-pick resolution — only selected item IDs from each side are re-inserted', async () => {
    const dayId = 'japan-2026/2026-04-01-abc'
    const existing = makeFullTrip({
      days: [makePersistedDay({ id: dayId, date: '2026-04-01' })],
      items: [
        makePersistedItem({
          id: 'ex-A',
          day_id: dayId,
          name: 'Existing A',
          sort_order: 0,
        }),
        makePersistedItem({
          id: 'ex-B',
          day_id: dayId,
          name: 'Existing B',
          sort_order: 1,
        }),
      ],
    })
    const incoming = makeTripFolder({
      days: [
        makeDay({
          date: '2026-04-01',
          body: 'Different body triggers conflict',
          items: [
            makeItem({ id: 'in-C', name: 'Incoming C' }),
            makeItem({ id: 'in-D', name: 'Incoming D' }),
          ],
        }),
      ],
    })

    const plan = computeMergePlan(incoming, existing)
    expect(plan.conflictingDays).toHaveLength(1)

    // Keep ex-A (from existing) and in-D (from incoming)
    const resolutions = new Map<string, DayResolution>([
      ['2026-04-01', { cherryPick: ['ex-A', 'in-D'] }],
    ])
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]

    // Must DELETE all items for the existing day first
    const deleteItemsStmt = statements.find(
      (s) =>
        s.sql === 'DELETE FROM items WHERE day_id = ?' && s.params[0] === dayId,
    )
    expect(deleteItemsStmt).toBeDefined()

    // Exactly 2 item INSERTs (ex-A and in-D)
    const itemInserts = statements.filter((s) =>
      s.sql.startsWith('INSERT INTO items'),
    )
    expect(itemInserts).toHaveLength(2)

    const insertedIds = itemInserts.map((s) => s.params[0])
    expect(insertedIds).toContain('ex-A')
    expect(insertedIds).toContain('in-D')
    expect(insertedIds).not.toContain('ex-B')
    expect(insertedIds).not.toContain('in-C')
  })

  // -------------------------------------------------------------------------
  // 6. Full merge round-trip
  // -------------------------------------------------------------------------

  it('full merge round-trip — new, unchanged, and conflicting days → single executeBatch with correct statement count', async () => {
    const day1Id = 'japan-2026/2026-04-01-abc'
    const day2Id = 'japan-2026/2026-04-02-abc'

    const existing = makeFullTrip({
      days: [
        // day1 — will be unchanged
        makePersistedDay({
          id: day1Id,
          date: '2026-04-01',
          day_number: 1,
          body: 'Unchanged',
        }),
        // day2 — will conflict (different body)
        makePersistedDay({
          id: day2Id,
          date: '2026-04-02',
          day_number: 2,
          body: 'Original',
        }),
      ],
      items: [
        makePersistedItem({
          id: 'item-day2',
          day_id: day2Id,
          name: 'Existing Activity',
        }),
      ],
    })

    const incoming = makeTripFolder({
      days: [
        // day1 — unchanged
        makeDay({
          date: '2026-04-01',
          day_number: 1,
          body: 'Unchanged',
          items: [],
        }),
        // day2 — conflict (different body)
        makeDay({
          date: '2026-04-02',
          day_number: 2,
          body: 'Incoming body',
          items: [makeItem({ id: 'new-item-day2', name: 'New Activity' })],
        }),
        // day3 — brand new
        makeDay({
          date: '2026-04-03',
          day_number: 3,
          body: 'New day',
          items: [makeItem({ id: 'item-day3', name: 'Hike' })],
        }),
      ],
    })

    const plan = computeMergePlan(incoming, existing)

    expect(plan.newDays).toHaveLength(1)
    expect(plan.unchangedDays).toHaveLength(1)
    expect(plan.conflictingDays).toHaveLength(1)

    // Take incoming for the conflicting day
    const resolutions = new Map<string, DayResolution>([
      ['2026-04-02', 'take-incoming'],
    ])
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    // Single executeBatch call
    expect(db.executeBatch).toHaveBeenCalledOnce()

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]

    // Trip UPDATE must be present
    expect(statements.some((s) => s.sql.startsWith('UPDATE trips SET'))).toBe(
      true,
    )

    // Destinations DELETE + INSERT must be present (merge always replaces)
    expect(
      statements.some(
        (s) => s.sql === 'DELETE FROM destinations WHERE trip_id = ?',
      ),
    ).toBe(true)
    expect(
      statements.some((s) => s.sql.startsWith('INSERT INTO destinations')),
    ).toBe(true)

    // day3 (new) INSERT present
    const dayInserts = statements.filter((s) =>
      s.sql.startsWith('INSERT INTO days'),
    )
    expect(dayInserts.length).toBeGreaterThanOrEqual(1)

    // day2 conflict (take-incoming): items deleted, then day deleted, then new day inserted
    const deleteItemsForDay2 = statements.filter(
      (s) =>
        s.sql === 'DELETE FROM items WHERE day_id = ?' &&
        s.params[0] === day2Id,
    )
    expect(deleteItemsForDay2).toHaveLength(1)

    const deleteDayStmt = statements.find(
      (s) =>
        s.sql === 'DELETE FROM days WHERE id = ?' && s.params[0] === day2Id,
    )
    expect(deleteDayStmt).toBeDefined()

    // No day1 DELETE (it is unchanged — keep-existing logic path is implicit)
    const deleteDay1 = statements.filter(
      (s) =>
        s.sql === 'DELETE FROM days WHERE id = ?' && s.params[0] === day1Id,
    )
    expect(deleteDay1).toHaveLength(0)

    // Total statement count must be deterministic:
    // UPDATE trips(1) + DELETE destinations(1) + INSERT destinations(1) [Tokyo]
    // + DELETE trip_tags(1)
    // + INSERT days day3(1) + INSERT items day3(1) [Hike]
    // + DELETE items day2(1) + DELETE days day2(1) + INSERT days day2(1) + INSERT items day2(1) [New Activity]
    // = 10 statements minimum (tags may add more if trip has tags)
    expect(statements.length).toBeGreaterThanOrEqual(10)
  })
})
