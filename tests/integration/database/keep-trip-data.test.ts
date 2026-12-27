// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import type { Booking, Day, Trip, TripFolder } from '@/lib/trkip-format'
import type { DayResolution } from '@/domains/trip-data/types/import-types'
import {
  applyMergePlan,
  computeMergePlan,
} from '@/domains/trip-data/services/merge-service'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { openAppDatabase, type AppDatabase } from '@test/helpers/app-database'
import {
  importService,
  readSampleFolder,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

type Tables = Record<string, SqliteAdapterRow[]>

const DAY_1 = '2027-05-10'
const DAY_2 = '2027-05-11'

/** The tables that a file without bookings, budget, map and tags leaves alone. */
const UNMENTIONED = [
  'bookings',
  'booking_item_links',
  'booking_attachments',
  'booking_budget_overrides',
  'budget_plans',
  'budget_categories',
  'pins',
  'routes',
  'trip_tags',
]

const pick = (tables: Tables, names: readonly string[]): Tables =>
  Object.fromEntries(names.map((name) => [name, tables[name]]))

const withoutBookings = (folder: TripFolder): TripFolder => ({
  ...folder,
  trip: { ...folder.trip, bookings: undefined },
})

const changeTrip = (folder: TripFolder, change: Partial<Trip>): TripFolder => ({
  ...folder,
  trip: { ...folder.trip, ...change },
})

const rowOf = (tables: Tables, table: string, id: string): SqliteAdapterRow => {
  const row = tables[table].find((candidate) => candidate['id'] === id)
  if (!row) throw new Error(`${table} has no row "${id}".`)
  return row
}

const idsOf = (rows: readonly SqliteAdapterRow[]): unknown[] =>
  rows.map((row) => row['id'])

const changeDay = (
  folder: TripFolder,
  date: string,
  change: (day: Day) => Day,
): TripFolder => ({
  ...folder,
  days: folder.days.map((day) => (day.date === date ? change(day) : day)),
})

async function merge(
  db: ISqliteAdapter,
  incoming: TripFolder,
  resolutions: Record<string, DayResolution> = {},
): Promise<void> {
  const existing = await new TripRepository(db).findWithEverything(TRIP)
  if (!existing) throw new Error('The trip is gone.')
  await applyMergePlan(
    computeMergePlan(incoming, existing),
    new Map(Object.entries(resolutions)),
    db,
  )
}

describe('A merge keeps what the incoming file does not mention', () => {
  let app: AppDatabase
  let before: Tables

  beforeEach(async () => {
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
    before = await app.tables()
  })

  afterEach(() => vi.unstubAllGlobals())

  it('keeps the bookings when the file has none', async () => {
    await merge(app.db, withoutBookings(readSampleFolder()))

    const after = await app.tables()
    expect(pick(after, UNMENTIONED)).toEqual(pick(before, UNMENTIONED))
  })

  it('keeps links, routes and day pins when the user takes the incoming day', async () => {
    const incoming = changeDay(
      withoutBookings(readSampleFolder()),
      DAY_1,
      (day) => ({ ...day, title: 'A new title' }),
    )
    await merge(app.db, incoming, { [DAY_1]: 'take-incoming' })

    const after = await app.tables()
    expect(after['days'].map((day) => day['title'])).toContain('A new title')
    expect(pick(after, UNMENTIONED)).toEqual(pick(before, UNMENTIONED))
  })

  it('keeps the links and routes of the stops that a cherry-pick keeps', async () => {
    const incoming = changeDay(
      withoutBookings(readSampleFolder()),
      DAY_1,
      (day) => ({
        ...day,
        items: [{ id: 'new-stop', type: 'activity', name: 'New stop' }],
      }),
    )
    await merge(app.db, incoming, {
      [DAY_1]: { cherryPick: ['metro-to-hotel', 'drop-bags', 'new-stop'] },
    })

    const after = await app.tables()
    const day = after['days'].find((row) => row['date'] === DAY_1)
    const stops = after['items']
      .filter((row) => row['day_id'] === day?.['id'])
      .sort((a, b) => Number(a['sort_order']) - Number(b['sort_order']))
    expect(idsOf(stops)).toEqual(['metro-to-hotel', 'drop-bags', 'new-stop'])
    // The stop "arrive-lisbon" is gone, and its link and its route go with it.
    expect(after['booking_item_links']).toEqual([
      { booking_id: 'other-booking', item_id: 'other-stop-1' },
      { booking_id: 'sample-hotel-lisbon', item_id: 'drop-bags' },
    ])
    expect(idsOf(after['routes'])).toEqual(['other-route', 'route-2'])
    expect(await app.rowsWithoutParent()).toEqual({})
  })

  it('updates a booking of the file and keeps the rest of that booking', async () => {
    const folder = readSampleFolder()
    const flight = folder.trip.bookings?.[0] as Booking
    await merge(
      app.db,
      changeTrip(folder, {
        bookings: [{ ...flight, name: 'New flight', status: undefined }],
      }),
    )

    const after = await app.tables()
    const old = rowOf(before, 'bookings', flight.id)
    expect(rowOf(after, 'bookings', flight.id)).toMatchObject({
      name: 'New flight',
      status: old['status'],
      created_at: old['created_at'],
    })
    expect(idsOf(after['bookings'])).toEqual(idsOf(before['bookings']))
    const parts = UNMENTIONED.filter((name) => name !== 'bookings')
    expect(pick(after, parts)).toEqual(pick(before, parts))
  })

  it('takes the links that the file lists, without the unknown stops', async () => {
    const folder = readSampleFolder()
    const flight = folder.trip.bookings?.[0] as Booking
    await merge(
      app.db,
      changeTrip(folder, {
        bookings: [
          { ...flight, item_ids: ['drop-bags', 'no-such-stop', 'drop-bags'] },
        ],
      }),
    )

    const links = (await app.tables())['booking_item_links']
    expect(links.filter((row) => row['booking_id'] === flight.id)).toEqual([
      { booking_id: flight.id, item_id: 'drop-bags' },
    ])
  })

  it('takes the budget and the pins of the file, and keeps the others', async () => {
    const day = rowOf(before, 'pins', 'day-pin')['day_id']
    const pin = {
      trip_id: TRIP,
      source: 'user' as const,
      sort_order: null,
      location: { lat: 1, lng: 2 },
      poi_data: null,
      created_at: '',
      updated_at: '',
    }
    await merge(
      app.db,
      changeTrip(withoutBookings(readSampleFolder()), {
        budget: {
          home_currency: 'SGD',
          total_amount: 9000,
          categories: [{ category: 'food', allocated_amount: 450 }],
        },
        map: {
          pins: [
            { ...pin, id: 'trip-pin', day_id: `${TRIP}/${DAY_2}-old` },
            { ...pin, id: 'day-pin', day_id: 'a-day-of-another-phone' },
            { ...pin, id: 'new-pin', day_id: 'a-day-of-another-phone' },
          ],
          tile_regions: [],
          poi_cache: {},
        },
      }),
      { [DAY_2]: 'take-incoming' },
    )

    const after = await app.tables()
    expect(rowOf(after, 'budget_plans', 'plan')['total_amount']).toBe(9000)
    expect(rowOf(after, 'budget_categories', 'plan-food')).toMatchObject({
      allocated_amount: 450,
    })
    expect(rowOf(after, 'budget_categories', 'plan-hotels')).toEqual(
      rowOf(before, 'budget_categories', 'plan-hotels'),
    )
    expect(rowOf(after, 'pins', 'day-pin')).toMatchObject({
      day_id: day,
      lat: 1,
    })
    expect(rowOf(after, 'pins', 'new-pin')['day_id']).toBeNull()
    expect(await app.rowsWithoutParent()).toEqual({})
  })

  it('changes nothing when a stop of the file belongs to another trip', async () => {
    const incoming = changeDay(readSampleFolder(), DAY_1, (day) => ({
      ...day,
      items: [{ id: 'other-stop-1', type: 'activity', name: 'Stolen stop' }],
    }))
    await expect(
      merge(app.db, incoming, { [DAY_1]: 'take-incoming' }),
    ).rejects.toThrow('UNIQUE constraint failed: items.id')
    expect(await app.tables()).toEqual(before)
  })
})

describe('An import with replace keeps what the file does not mention', () => {
  let app: AppDatabase
  let before: Tables

  const replace = (folder: TripFolder) =>
    importService(app.db).replaceTrip(TRIP, folder)

  beforeEach(async () => {
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
    before = await app.tables()
  })

  afterEach(() => vi.unstubAllGlobals())

  it('keeps everything around the days', async () => {
    await replace(withoutBookings(readSampleFolder()))

    const after = await app.tables()
    const parts = [...UNMENTIONED, 'days', 'items']
    expect(pick(after, parts)).toEqual(pick(before, parts))
  })

  it('removes the days that the file does not hold, but not their pins', async () => {
    const folder = withoutBookings(readSampleFolder())
    const lastDay = folder.days[folder.days.length - 1]
    await replace({
      ...folder,
      // The last day becomes the first one, and its stops keep their IDs.
      days: [{ ...lastDay, day_number: 1 }],
    })

    const after = await app.tables()
    expect(after['days'].filter((day) => day['trip_id'] === TRIP)).toHaveLength(
      1,
    )
    expect(rowOf(after, 'pins', 'day-pin')).toEqual({
      ...rowOf(before, 'pins', 'day-pin'),
      day_id: null,
    })
    const parts = ['bookings', 'booking_attachments', 'budget_plans']
    expect(pick(after, parts)).toEqual(pick(before, parts))
    expect(await app.rowsWithoutParent()).toEqual({})
  })

  it('keeps a stop that moves to another day, and swaps two day numbers', async () => {
    const folder = withoutBookings(readSampleFolder())
    const [first, second, ...others] = folder.days
    await replace({
      ...folder,
      days: [
        { ...first, day_number: 2, items: [] },
        {
          ...second,
          day_number: 1,
          items: [...first.items, ...second.items],
        },
        ...others,
      ],
    })

    const after = await app.tables()
    const parts = ['booking_item_links', 'routes', 'pins']
    expect(pick(after, parts)).toEqual(pick(before, parts))
    expect(after['items']).toHaveLength(before['items'].length)
  })

  it('refuses a trip that does not exist', async () => {
    const folder = changeTrip(readSampleFolder(), { slug: 'no-trip' })
    await expect(
      importService(app.db).replaceTrip('no-trip', { ...folder, days: [] }),
    ).rejects.toThrow('trip "no-trip" does not exist')
  })
})

describe('A first import works with the rules of the database', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('points the pins to the new days and drops a link to an unknown stop', async () => {
    const app = await openAppDatabase()
    const folder = readSampleFolder()
    const flight = folder.trip.bookings?.[0] as Booking
    const pin = {
      trip_id: TRIP,
      source: 'user' as const,
      sort_order: null,
      location: { lat: 1, lng: 2 },
      poi_data: null,
      created_at: '',
      updated_at: '',
    }
    const { serializeFolder } = await import('@/lib/trkip-format')
    const files = serializeFolder(
      changeTrip(folder, {
        bookings: [{ ...flight, item_ids: ['arrive-lisbon', 'no-such-stop'] }],
        map: {
          pins: [
            { ...pin, id: 'known-day', day_id: `${TRIP}/${DAY_2}-old` },
            { ...pin, id: 'unknown-day', day_id: 'day-of-another-phone' },
          ],
          tile_regions: [],
          poi_cache: {},
        },
      }),
    )

    const result = await importService(app.db).importTrip(files)

    expect(result.status).toBe('success')
    expect(result.warnings.map((warning) => warning.code)).toContain(
      'UNKNOWN_ITEM',
    )
    const tables = await app.tables()
    const day = tables['days'].find((row) => row['date'] === DAY_2)
    expect(rowOf(tables, 'pins', 'known-day')['day_id']).toBe(day?.['id'])
    expect(rowOf(tables, 'pins', 'unknown-day')['day_id']).toBeNull()
    expect(tables['booking_item_links']).toEqual([
      { booking_id: flight.id, item_id: 'arrive-lisbon' },
    ])
  })
})
