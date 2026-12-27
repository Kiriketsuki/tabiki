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
import type {
  DayResolution,
  MergePlan,
} from '@/domains/trip-data/types/import-types'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'

// ---------------------------------------------------------------------------
// Fixture helpers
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

describe('computeMergePlan', () => {
  it('all new days — incoming has dates not in existing', () => {
    const existing = makeFullTrip({ days: [], items: [] })
    const incoming = makeTripFolder({
      days: [
        makeDay({ date: '2026-04-01', day_number: 1 }),
        makeDay({ date: '2026-04-02', day_number: 2 }),
      ],
    })

    const plan = computeMergePlan(incoming, existing)

    expect(plan.newDays).toHaveLength(2)
    expect(plan.conflictingDays).toHaveLength(0)
    expect(plan.unchangedDays).toHaveLength(0)
    expect(plan.newDays.map((d) => d.date)).toEqual([
      '2026-04-01',
      '2026-04-02',
    ])
  })

  it('all identical days — incoming matches existing exactly', () => {
    const dayId = 'japan-2026/2026-04-01-abc'
    const existing = makeFullTrip({
      days: [
        makePersistedDay({
          id: dayId,
          date: '2026-04-01',
          day_number: 1,
          body: 'A great day',
        }),
      ],
      items: [
        makePersistedItem({
          id: 'item-1',
          day_id: dayId,
          name: 'Visit Shinjuku',
        }),
      ],
    })
    const incoming = makeTripFolder({
      days: [
        makeDay({
          date: '2026-04-01',
          day_number: 1,
          body: 'A great day',
          items: [makeItem({ id: 'item-1', name: 'Visit Shinjuku' })],
        }),
      ],
    })

    const plan = computeMergePlan(incoming, existing)

    expect(plan.newDays).toHaveLength(0)
    expect(plan.conflictingDays).toHaveLength(0)
    expect(plan.unchangedDays).toHaveLength(1)
    expect(plan.unchangedDays[0]).toBe('2026-04-01')
  })

  it('mixed: new + unchanged + conflicting — correct bucketing', () => {
    const day1Id = 'japan-2026/2026-04-01-abc'
    const day2Id = 'japan-2026/2026-04-02-abc'

    const existing = makeFullTrip({
      days: [
        makePersistedDay({
          id: day1Id,
          date: '2026-04-01',
          day_number: 1,
          body: 'Unchanged body',
        }),
        makePersistedDay({
          id: day2Id,
          date: '2026-04-02',
          day_number: 2,
          body: 'Original body',
        }),
      ],
      items: [],
    })

    const incoming = makeTripFolder({
      days: [
        // New date not in existing
        makeDay({ date: '2026-04-03', day_number: 3, body: 'Brand new day' }),
        // Identical to existing
        makeDay({ date: '2026-04-01', day_number: 1, body: 'Unchanged body' }),
        // Conflict: same date, different body
        makeDay({ date: '2026-04-02', day_number: 2, body: 'Modified body' }),
      ],
    })

    const plan = computeMergePlan(incoming, existing)

    expect(plan.newDays).toHaveLength(1)
    expect(plan.newDays[0].date).toBe('2026-04-03')

    expect(plan.unchangedDays).toHaveLength(1)
    expect(plan.unchangedDays[0]).toBe('2026-04-01')

    expect(plan.conflictingDays).toHaveLength(1)
    expect(plan.conflictingDays[0].date).toBe('2026-04-02')
  })

  it('conflict from different item — same date, same day fields, different item name', () => {
    const dayId = 'japan-2026/2026-04-01-abc'
    const existing = makeFullTrip({
      days: [
        makePersistedDay({ id: dayId, date: '2026-04-01', day_number: 1 }),
      ],
      items: [
        makePersistedItem({
          id: 'item-1',
          day_id: dayId,
          name: 'Original Name',
        }),
      ],
    })
    const incoming = makeTripFolder({
      days: [
        makeDay({
          date: '2026-04-01',
          day_number: 1,
          items: [makeItem({ id: 'item-1', name: 'Different Name' })],
        }),
      ],
    })

    const plan = computeMergePlan(incoming, existing)

    expect(plan.conflictingDays).toHaveLength(1)
    expect(plan.conflictingDays[0].date).toBe('2026-04-01')
    expect(plan.newDays).toHaveLength(0)
    expect(plan.unchangedDays).toHaveLength(0)
  })

  it('conflict from different day body — same items but body changed', () => {
    const dayId = 'japan-2026/2026-04-01-abc'
    const existing = makeFullTrip({
      days: [
        makePersistedDay({
          id: dayId,
          date: '2026-04-01',
          day_number: 1,
          body: 'Original body',
        }),
      ],
      items: [
        makePersistedItem({
          id: 'item-1',
          day_id: dayId,
          name: 'Visit Shinjuku',
        }),
      ],
    })
    const incoming = makeTripFolder({
      days: [
        makeDay({
          date: '2026-04-01',
          day_number: 1,
          body: 'Updated body',
          items: [makeItem({ id: 'item-1', name: 'Visit Shinjuku' })],
        }),
      ],
    })

    const plan = computeMergePlan(incoming, existing)

    expect(plan.conflictingDays).toHaveLength(1)
    expect(plan.conflictingDays[0].date).toBe('2026-04-01')
  })

  it('conflict from different title — same items, same body, different title', () => {
    const dayId = 'japan-2026/2026-04-01-abc'
    const existing = makeFullTrip({
      days: [
        makePersistedDay({
          id: dayId,
          date: '2026-04-01',
          day_number: 1,
          title: 'Original Title',
          body: '',
        }),
      ],
      items: [],
    })
    const incoming = makeTripFolder({
      days: [
        makeDay({
          date: '2026-04-01',
          day_number: 1,
          title: 'Different Title',
          body: '',
        }),
      ],
    })

    const plan = computeMergePlan(incoming, existing)

    expect(plan.conflictingDays).toHaveLength(1)
    expect(plan.conflictingDays[0].date).toBe('2026-04-01')
  })

  it('new item added to existing day — goes to conflict, not unchanged', () => {
    const dayId = 'japan-2026/2026-04-01-abc'
    const existing = makeFullTrip({
      days: [
        makePersistedDay({ id: dayId, date: '2026-04-01', day_number: 1 }),
      ],
      items: [
        makePersistedItem({ id: 'item-1', day_id: dayId, name: 'Item One' }),
      ],
    })
    const incoming = makeTripFolder({
      days: [
        makeDay({
          date: '2026-04-01',
          day_number: 1,
          items: [
            makeItem({ id: 'item-1', name: 'Item One' }),
            makeItem({ id: 'item-2', name: 'Item Two' }),
          ],
        }),
      ],
    })

    const plan = computeMergePlan(incoming, existing)

    expect(plan.conflictingDays).toHaveLength(1)
    expect(plan.unchangedDays).toHaveLength(0)
  })

  it('empty incoming — no days in incoming folder', () => {
    const existing = makeFullTrip({
      days: [
        makePersistedDay({ id: 'day-1', date: '2026-04-01', day_number: 1 }),
      ],
      items: [],
    })
    const incoming = makeTripFolder({ days: [] })

    const plan = computeMergePlan(incoming, existing)

    expect(plan.newDays).toHaveLength(0)
    expect(plan.conflictingDays).toHaveLength(0)
    expect(plan.unchangedDays).toHaveLength(0)
  })

  it('items with location and cost — identical items are unchanged', () => {
    const dayId = 'japan-2026/2026-04-01-abc'
    const existing = makeFullTrip({
      days: [
        makePersistedDay({ id: dayId, date: '2026-04-01', day_number: 1 }),
      ],
      items: [
        makePersistedItem({
          id: 'item-1',
          day_id: dayId,
          name: 'Visit Temple',
          location: { name: 'Senso-ji', lat: 35.71, lng: 139.79 },
          cost: { amount: 500, currency: 'JPY' },
        }),
      ],
    })
    const incoming = makeTripFolder({
      days: [
        makeDay({
          date: '2026-04-01',
          day_number: 1,
          items: [
            makeItem({
              id: 'item-1',
              name: 'Visit Temple',
              location: { name: 'Senso-ji', lat: 35.71, lng: 139.79 },
              cost: { amount: 500, currency: 'JPY' },
            }),
          ],
        }),
      ],
    })

    const plan = computeMergePlan(incoming, existing)
    expect(plan.unchangedDays).toContain('2026-04-01')
    expect(plan.conflictingDays).toHaveLength(0)
  })

  it('items with different location — conflict detected', () => {
    const dayId = 'japan-2026/2026-04-01-abc'
    const existing = makeFullTrip({
      days: [
        makePersistedDay({ id: dayId, date: '2026-04-01', day_number: 1 }),
      ],
      items: [
        makePersistedItem({
          id: 'item-1',
          day_id: dayId,
          name: 'Visit Temple',
          location: { name: 'Senso-ji' },
        }),
      ],
    })
    const incoming = makeTripFolder({
      days: [
        makeDay({
          date: '2026-04-01',
          day_number: 1,
          items: [
            makeItem({
              id: 'item-1',
              name: 'Visit Temple',
              location: { name: 'Meiji Shrine' },
            }),
          ],
        }),
      ],
    })

    const plan = computeMergePlan(incoming, existing)
    expect(plan.conflictingDays).toHaveLength(1)
  })

  it('different day_number — no conflict, because the number follows from the date', () => {
    const dayId = 'japan-2026/2026-04-01-abc'
    const existing = makeFullTrip({
      days: [
        makePersistedDay({ id: dayId, date: '2026-04-01', day_number: 1 }),
      ],
      items: [],
    })
    const incoming = makeTripFolder({
      days: [makeDay({ date: '2026-04-01', day_number: 2 })],
    })

    const plan = computeMergePlan(incoming, existing)
    expect(plan.conflictingDays).toEqual([])
    expect(plan.unchangedDays).toHaveLength(1)
  })

  it('different cities — conflict detected', () => {
    const dayId = 'japan-2026/2026-04-01-abc'
    const existing = makeFullTrip({
      days: [
        makePersistedDay({
          id: dayId,
          date: '2026-04-01',
          day_number: 1,
          cities: ['Tokyo'],
        }),
      ],
      items: [],
    })
    const incoming = makeTripFolder({
      days: [makeDay({ date: '2026-04-01', day_number: 1, cities: ['Osaka'] })],
    })

    const plan = computeMergePlan(incoming, existing)
    expect(plan.conflictingDays).toHaveLength(1)
  })

  it('MergePlan has correct tripSlug — uses existing.trip.slug', () => {
    const existing = makeFullTrip({
      trip: makePersistedTrip({ slug: 'japan-2026' }),
    })
    const incoming = makeTripFolder()

    const plan = computeMergePlan(incoming, existing)

    expect(plan.tripSlug).toBe('japan-2026')
  })

  it('MergePlan includes incoming and existing references', () => {
    const existing = makeFullTrip()
    const incoming = makeTripFolder()

    const plan = computeMergePlan(incoming, existing)

    expect(plan.incoming).toBe(incoming)
    expect(plan.existing).toBe(existing)
  })
})

// ---------------------------------------------------------------------------
// applyMergePlan tests
// ---------------------------------------------------------------------------

describe('applyMergePlan', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  function makePlan(overrides?: Partial<MergePlan>): MergePlan {
    return {
      tripSlug: 'japan-2026',
      incoming: makeTripFolder(),
      existing: makeFullTrip(),
      newDays: [],
      conflictingDays: [],
      unchangedDays: [],
      ...overrides,
    }
  }

  it('keep-existing resolution — no DELETE/INSERT statements for the conflicting day', async () => {
    const existingDay = makePersistedDay({
      id: 'japan-2026/2026-04-01-abc',
      date: '2026-04-01',
    })
    const incomingDay = makeDay({ date: '2026-04-01', body: 'changed' })
    const plan = makePlan({
      conflictingDays: [
        {
          date: '2026-04-01',
          existingDay,
          incomingDay,
          existingItems: [],
          incomingItems: [],
        },
      ],
    })
    const resolutions = new Map<string, DayResolution>([
      ['2026-04-01', 'keep-existing'],
    ])
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]
    const sqls = statements.map((s) => s.sql)
    // None of the statements should touch this day's id
    expect(sqls.some((s) => s.includes('DELETE FROM days'))).toBe(false)
    expect(sqls.some((s) => s.includes('DELETE FROM items WHERE day_id'))).toBe(
      false,
    )
  })

  it('absent resolution (no map entry) — defaults to keep-existing, no day/item statements emitted', async () => {
    const existingDay = makePersistedDay({
      id: 'japan-2026/2026-04-01-abc',
      date: '2026-04-01',
    })
    const incomingDay = makeDay({ date: '2026-04-01', body: 'changed' })
    const plan = makePlan({
      conflictingDays: [
        {
          date: '2026-04-01',
          existingDay,
          incomingDay,
          existingItems: [
            makePersistedItem({ id: 'item-1', day_id: existingDay.id }),
          ],
          incomingItems: [makeItem({ id: 'item-2', name: 'New' })],
        },
      ],
    })
    // Empty resolutions map — no entry for '2026-04-01'
    const resolutions = new Map<string, DayResolution>()
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]
    const sqls = statements.map((s) => s.sql)
    // No statements should touch this day's items or the day itself
    expect(sqls.some((s) => s.includes('DELETE FROM days'))).toBe(false)
    expect(sqls.some((s) => s.includes('DELETE FROM items WHERE day_id'))).toBe(
      false,
    )
  })

  it('empty cherry-pick resolution — throws descriptive error, no DB statements emitted', async () => {
    const existingDay = makePersistedDay({
      id: 'japan-2026/2026-04-01-abc',
      date: '2026-04-01',
    })
    const incomingDay = makeDay({ date: '2026-04-01', body: 'changed' })
    const plan = makePlan({
      conflictingDays: [
        {
          date: '2026-04-01',
          existingDay,
          incomingDay,
          existingItems: [
            makePersistedItem({ id: 'item-1', day_id: existingDay.id }),
          ],
          incomingItems: [makeItem({ id: 'item-2', name: 'New' })],
        },
      ],
    })
    const resolutions = new Map<string, DayResolution>([
      ['2026-04-01', { cherryPick: [] }],
    ])
    const db = makeMockAdapter()

    await expect(applyMergePlan(plan, resolutions, db)).rejects.toThrow(
      'Cherry-pick resolution must select at least one item ID',
    )
    expect(db.executeBatch).not.toHaveBeenCalled()
  })

  it('take-incoming resolution — updates the day in place, inserts new items, deletes old ones', async () => {
    const existingDay = makePersistedDay({
      id: 'japan-2026/2026-04-01-abc',
      date: '2026-04-01',
    })
    const incomingDay = makeDay({
      date: '2026-04-01',
      body: 'changed',
      items: [makeItem({ id: 'item-new', name: 'New Activity' })],
    })
    const plan = makePlan({
      existing: makeFullTrip({
        days: [existingDay],
        items: [makePersistedItem({ id: 'item-old', day_id: existingDay.id })],
      }),
      conflictingDays: [
        {
          date: '2026-04-01',
          existingDay,
          incomingDay,
          existingItems: [
            makePersistedItem({ id: 'item-old', day_id: existingDay.id }),
          ],
          incomingItems: [makeItem({ id: 'item-new', name: 'New Activity' })],
        },
      ],
    })
    const resolutions = new Map<string, DayResolution>([
      ['2026-04-01', 'take-incoming'],
    ])
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]
    const sqls = statements.map((s) => s.sql)

    // The day keeps its ID, so its pins and routes stay with it
    const dayUpdate = statements.find((s) =>
      s.sql.startsWith('UPDATE days SET trip_id'),
    )
    expect(dayUpdate?.params.at(-1)).toBe(existingDay.id)
    expect(sqls.some((s) => s.startsWith('DELETE FROM days'))).toBe(false)
    expect(sqls.some((s) => s.startsWith('INSERT INTO days'))).toBe(false)

    // The new item comes in, and only the old item goes
    const itemInsert = statements.find((s) =>
      s.sql.startsWith('INSERT INTO items'),
    )
    expect(itemInsert?.params[0]).toBe('item-new')
    expect(statements).toContainEqual({
      sql: 'DELETE FROM items WHERE id = ?',
      params: ['item-old'],
    })
  })

  it('cherry-pick resolution — keeps the chosen items of both sides, deletes the others', async () => {
    const existingDay = makePersistedDay({
      id: 'japan-2026/2026-04-01-abc',
      date: '2026-04-01',
    })
    const keepExistingItem = makePersistedItem({
      id: 'ex-keep',
      day_id: existingDay.id,
      name: 'Keep existing',
    })
    const dropExistingItem = makePersistedItem({
      id: 'ex-drop',
      day_id: existingDay.id,
      name: 'Drop existing',
      sort_order: 1,
    })
    const keepIncomingItem = makeItem({ id: 'in-keep', name: 'Keep incoming' })
    const dropIncomingItem = makeItem({ id: 'in-drop', name: 'Drop incoming' })

    const plan = makePlan({
      existing: makeFullTrip({
        days: [existingDay],
        items: [keepExistingItem, dropExistingItem],
      }),
      conflictingDays: [
        {
          date: '2026-04-01',
          existingDay,
          incomingDay: makeDay({ date: '2026-04-01' }),
          existingItems: [keepExistingItem, dropExistingItem],
          incomingItems: [keepIncomingItem, dropIncomingItem],
        },
      ],
    })
    const resolutions = new Map<string, DayResolution>([
      ['2026-04-01', { cherryPick: ['ex-keep', 'in-keep'] }],
    ])
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]

    // The kept existing item stays in place, so its links and routes stay too
    const itemUpdates = statements.filter((s) =>
      s.sql.startsWith('UPDATE items SET'),
    )
    expect(itemUpdates.map((s) => s.params.at(-1))).toEqual(['ex-keep'])

    // Only the chosen incoming item comes in
    const itemInserts = statements.filter((s) =>
      s.sql.startsWith('INSERT INTO items'),
    )
    expect(itemInserts.map((s) => s.params[0])).toEqual(['in-keep'])

    // Only the item that the user did not keep goes
    const itemDeletes = statements.filter((s) =>
      s.sql.startsWith('DELETE FROM items'),
    )
    expect(itemDeletes.map((s) => s.params)).toEqual([['ex-drop']])

    // Existing items are ordered first (sort_order=0), incoming items follow (sort_order=1)
    const orderColumn = /SET (.*) WHERE/
      .exec(itemUpdates[0].sql)![1]
      .split(', ')
      .indexOf('sort_order = ?')
    expect(itemUpdates[0].params[orderColumn]).toBe(0)
    expect(itemInserts[0].params[9]).toBe(1)
  })

  it('cherry-pick replacement — keeps the original sort_order when an incoming stop replaces a dropped stop with the same ID', async () => {
    const existingDay = makePersistedDay({
      id: 'japan-2026/2026-04-01-abc',
      date: '2026-04-01',
    })
    const first = makePersistedItem({
      id: 'stop-1',
      day_id: existingDay.id,
      name: 'Old first',
      sort_order: 0,
    })
    const second = makePersistedItem({
      id: 'stop-2',
      day_id: existingDay.id,
      name: 'Second',
      sort_order: 1,
    })
    const third = makePersistedItem({
      id: 'stop-3',
      day_id: existingDay.id,
      name: 'Third',
      sort_order: 2,
    })
    const incomingFirst = makeItem({ id: 'stop-1', name: 'New first' })

    const plan = makePlan({
      existing: makeFullTrip({
        days: [existingDay],
        items: [first, second, third],
      }),
      conflictingDays: [
        {
          date: '2026-04-01',
          existingDay,
          incomingDay: makeDay({ date: '2026-04-01', items: [incomingFirst] }),
          existingItems: [second, third],
          incomingItems: [incomingFirst],
        },
      ],
    })
    const resolutions = new Map<string, DayResolution>([
      ['2026-04-01', { cherryPick: ['stop-1', 'stop-2', 'stop-3'] }],
    ])
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]
    const itemUpdates = statements.filter((s) =>
      s.sql.startsWith('UPDATE items SET'),
    )
    const orderById = new Map(
      itemUpdates.map((s) => {
        const orderColumn = /SET (.*) WHERE/
          .exec(s.sql)![1]
          .split(', ')
          .indexOf('sort_order = ?')
        return [s.params.at(-1), s.params[orderColumn]]
      }),
    )

    expect(orderById.get('stop-1')).toBe(0)
    expect(orderById.get('stop-2')).toBe(1)
    expect(orderById.get('stop-3')).toBe(2)
  })

  it('cherry-pick collision — same ID in both existing and incoming throws descriptive error', async () => {
    const existingDay = makePersistedDay({
      id: 'japan-2026/2026-04-01-abc',
      date: '2026-04-01',
    })
    const sharedId = 'shared-item'
    const existingItem = makePersistedItem({
      id: sharedId,
      day_id: existingDay.id,
      name: 'Existing version',
    })
    const incomingItem = makeItem({ id: sharedId, name: 'Incoming version' })

    const plan = makePlan({
      conflictingDays: [
        {
          date: '2026-04-01',
          existingDay,
          incomingDay: makeDay({ date: '2026-04-01' }),
          existingItems: [existingItem],
          incomingItems: [incomingItem],
        },
      ],
    })
    const resolutions = new Map<string, DayResolution>([
      ['2026-04-01', { cherryPick: [sharedId] }],
    ])
    const db = makeMockAdapter()

    await expect(applyMergePlan(plan, resolutions, db)).rejects.toThrow(
      'Cherry-pick conflict: item ID(s) shared-item exist in both existing and incoming items',
    )
    expect(db.executeBatch).not.toHaveBeenCalled()
  })

  it('cherry-pick with unknown IDs — throws descriptive error, no DB statements emitted', async () => {
    const existingDay = makePersistedDay({
      id: 'japan-2026/2026-04-01-abc',
      date: '2026-04-01',
    })
    const incomingDay = makeDay({ date: '2026-04-01', body: 'changed' })
    const plan = makePlan({
      conflictingDays: [
        {
          date: '2026-04-01',
          existingDay,
          incomingDay,
          existingItems: [
            makePersistedItem({ id: 'item-1', day_id: existingDay.id }),
          ],
          incomingItems: [makeItem({ id: 'item-2', name: 'New' })],
        },
      ],
    })
    const resolutions = new Map<string, DayResolution>([
      ['2026-04-01', { cherryPick: ['nonexistent-id'] }],
    ])
    const db = makeMockAdapter()

    await expect(applyMergePlan(plan, resolutions, db)).rejects.toThrow(
      'Cherry-pick resolution references unknown item ID(s): nonexistent-id',
    )
    expect(db.executeBatch).not.toHaveBeenCalled()
  })

  it('new days inserted — INSERT INTO days and items for each new day', async () => {
    const newDay = makeDay({
      date: '2026-04-03',
      day_number: 3,
      items: [makeItem({ id: 'new-item-1', name: 'Hike' })],
    })
    const plan = makePlan({ newDays: [newDay] })
    const resolutions = new Map<string, DayResolution>()
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]
    const sqls = statements.map((s) => s.sql)

    expect(sqls.some((s) => s.startsWith('INSERT INTO days'))).toBe(true)
    expect(sqls.some((s) => s.startsWith('INSERT INTO items'))).toBe(true)
  })

  it('trip metadata updated — UPDATE trips SET ... WHERE id = ? with incoming values', async () => {
    const plan = makePlan({
      incoming: makeTripFolder({
        trip: makeTrip({ name: 'Japan 2026 Updated' }),
      }),
    })
    const resolutions = new Map<string, DayResolution>()
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]
    const updateStmt = statements.find((s) =>
      s.sql.startsWith('UPDATE trips SET'),
    )
    expect(updateStmt).toBeDefined()
    expect(updateStmt?.sql).toMatch(/WHERE id = \?$/)
    // Last param is the slug used in WHERE id = ?
    expect(updateStmt?.params[updateStmt.params.length - 1]).toBe('japan-2026')
    // name param is present somewhere in the SET values
    expect(updateStmt?.params).toContain('Japan 2026 Updated')
  })

  it('destinations replaced — DELETE FROM destinations then INSERT new ones', async () => {
    const plan = makePlan({
      incoming: makeTripFolder({
        trip: makeTrip({
          destinations: [{ name: 'Osaka', lat: 34.6937, lng: 135.5023 }],
        }),
      }),
    })
    const resolutions = new Map<string, DayResolution>()
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]
    const sqls = statements.map((s) => s.sql)

    const deleteDestIdx = sqls.indexOf(
      'DELETE FROM destinations WHERE trip_id = ?',
    )
    const insertDestIdx = sqls.findIndex((s) =>
      s.startsWith('INSERT INTO destinations'),
    )
    expect(deleteDestIdx).toBeGreaterThanOrEqual(0)
    expect(insertDestIdx).toBeGreaterThan(deleteDestIdx)
  })

  it('all statements in single executeBatch — executeBatch called exactly once', async () => {
    const plan = makePlan({
      newDays: [makeDay({ date: '2026-04-02', day_number: 2 })],
    })
    const resolutions = new Map<string, DayResolution>()
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    expect(db.executeBatch).toHaveBeenCalledOnce()
  })

  it('tags from incoming trip are inserted during merge', async () => {
    const tripWithTags = makeTrip()
    // Add tags as extra fields (extractTags reads from index signature)
    const taggedTrip = { ...tripWithTags, tags: ['japan', 'food'] } as Trip
    const plan = makePlan({
      incoming: makeTripFolder({ trip: taggedTrip }),
    })
    const resolutions = new Map<string, DayResolution>()
    const db = makeMockAdapter()

    await applyMergePlan(plan, resolutions, db)

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]
    const tagInserts = statements.filter(
      (s) => s.sql === 'INSERT INTO trip_tags (trip_id, tag) VALUES (?, ?)',
    )
    expect(tagInserts).toHaveLength(2)
    expect(tagInserts[0].params).toEqual(['japan-2026', 'japan'])
    expect(tagInserts[1].params).toEqual(['japan-2026', 'food'])
  })

  it('returns trip with preserved created_at from existing, not now', async () => {
    const existingCreatedAt = '2026-01-15T08:00:00.000Z'
    const plan = makePlan({
      existing: makeFullTrip({
        trip: makePersistedTrip({ created_at: existingCreatedAt }),
      }),
    })
    const resolutions = new Map<string, DayResolution>()
    const db = makeMockAdapter()

    const result = await applyMergePlan(plan, resolutions, db)

    expect(result.created_at).toBe(existingCreatedAt)
    // updated_at should be a recent timestamp, not the old one
    expect(result.updated_at).not.toBe(existingCreatedAt)
  })
})
