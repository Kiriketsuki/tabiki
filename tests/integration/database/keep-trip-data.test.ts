// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import {
  parseFolder,
  type Booking,
  type Day,
  type Trip,
  type TripFolder,
} from '@/lib/trkip-format'
import type { DayResolution } from '@/domains/trip-data/types/import-types'
import {
  applyMergePlan,
  computeMergePlan,
} from '@/domains/trip-data/services/merge-service'
import { ExportService } from '@/domains/trip-data/services/export-service'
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
      { booking_id: 'sample-hotel-lisbon', item_id: 'checkout-lisbon' },
      { booking_id: 'sample-hotel-lisbon', item_id: 'drop-bags' },
      { booking_id: 'sample-hotel-porto', item_id: 'checkin-porto' },
      { booking_id: 'sample-hotel-porto', item_id: 'checkout-porto' },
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

  it('asks for new routes only where the stops changed', async () => {
    const staleRoutes = async () =>
      (await app.tables())['routes']
        .filter((route) => route['stale'] === 1)
        .map((route) => route['id'])
    const [arrive, metro, ...others] = readSampleFolder().days[0].items
    const takeStops = (items: Day['items']) =>
      merge(
        app.db,
        changeDay(withoutBookings(readSampleFolder()), DAY_1, (day) => ({
          ...day,
          items,
        })),
        { [DAY_1]: 'take-incoming' },
      )

    await takeStops([arrive, { ...metro, time_start: '10:30' }, ...others])
    expect(await staleRoutes()).toEqual([])

    await takeStops([arrive, metro, ...others, { ...others[0], id: 'copy' }])
    expect(await staleRoutes()).toEqual([])

    const porto = { name: 'Porto', lat: 41.1, lng: -8.6 }
    await takeStops([arrive, { ...metro, location: porto }, ...others])
    expect(await staleRoutes()).toEqual(['route-1', 'route-2'])
  })

  it('keeps the links of the stops that the user keeps', async () => {
    const folder = changeDay(readSampleFolder(), DAY_1, (day) => ({
      ...day,
      title: 'Changed',
      items: [
        ...day.items,
        { id: 'new-stop', type: 'activity', name: 'New stop' },
      ],
    }))
    const flight = folder.trip.bookings?.[0] as Booking
    const incoming = changeTrip(folder, {
      bookings: [{ ...flight, item_ids: ['new-stop'] }],
    })
    const linksOfFlight = async () =>
      (await app.tables())['booking_item_links']
        .filter((link) => link['booking_id'] === flight.id)
        .map((link) => link['item_id'])

    await merge(app.db, incoming, { [DAY_1]: 'keep-existing' })
    expect(await linksOfFlight()).toEqual(['arrive-lisbon'])

    const onlyNewStop = changeDay(incoming, DAY_1, (day) => ({
      ...day,
      items: day.items.filter((item) => item.id === 'new-stop'),
    }))
    await merge(app.db, onlyNewStop, {
      [DAY_1]: { cherryPick: ['arrive-lisbon', 'metro-to-hotel', 'new-stop'] },
    })
    expect(await linksOfFlight()).toEqual(['arrive-lisbon', 'new-stop'])

    await merge(app.db, incoming, { [DAY_1]: 'take-incoming' })
    expect(await linksOfFlight()).toEqual(['new-stop'])
  })

  it('leaves out the entries of the budget and the map that it cannot read', async () => {
    const pin = {
      source: 'user',
      day_id: null,
      sort_order: null,
      poi_data: null,
      created_at: '',
      updated_at: '',
      location: { lat: 1, lng: 2 },
    }
    const blocks: Array<Record<string, unknown>> = [
      { budget: { home_currency: 'SGD', total_amount: 1 }, map: {} },
      { budget: 'much', map: 'a map' },
      {
        budget: {
          home_currency: 'SGD',
          total_amount: 5,
          categories: [
            { category: 'transport', allocated_amount: 1 },
            { category: 'food', allocated_amount: 2 },
          ],
        },
        map: {
          pins: [
            { ...pin, id: 'good' },
            { ...pin, id: 'other-pin' },
            { ...pin, id: 'nowhere', location: null },
            { ...pin, id: 'odd', source: 'odd' },
          ],
        },
      },
    ]
    for (const block of blocks) {
      await merge(app.db, changeTrip(readSampleFolder(), block))
    }

    const after = await app.tables()
    expect(idsOf(after['pins'])).toEqual([
      'day-pin',
      'good',
      'other-pin',
      'trip-pin',
    ])
    expect(rowOf(after, 'pins', 'other-pin')).toEqual(
      rowOf(before, 'pins', 'other-pin'),
    )
    expect(rowOf(after, 'budget_plans', 'plan')['total_amount']).toBe(5)
    expect(rowOf(after, 'budget_categories', 'plan-food')).toMatchObject({
      allocated_amount: 2,
    })
  })

  it('keeps the unknown fields that the file does not mention', async () => {
    const folder = withoutBookings(readSampleFolder())
    await merge(app.db, changeTrip(folder, { diary: 'x'.repeat(2500) }))
    await merge(app.db, changeTrip(folder, { packing: 'y'.repeat(2500) }))

    const extra = rowOf(await app.tables(), 'trips', TRIP)['extra_fields']
    const fields = JSON.parse(String(extra)) as Record<string, unknown>
    expect(Object.keys(fields).sort()).toEqual(['diary', 'packing'])
  })

  it.each([
    ['another day', `${TRIP}/${DAY_2}-old`],
    ['no day', null],
    ['an unknown day', 'day-of-another-phone'],
  ])(
    'does not touch the pin of a kept day when the file names %s',
    async (_name, dayId) => {
      const pin = {
        id: 'day-pin',
        trip_id: TRIP,
        source: 'user' as const,
        day_id: dayId,
        sort_order: 9,
        location: { lat: 50, lng: 2, name: 'Moved' },
        poi_data: null,
        created_at: '',
        updated_at: '',
      }
      const incoming = changeDay(
        changeTrip(readSampleFolder(), {
          map: { pins: [pin], tile_regions: [], poi_cache: {} },
        }),
        DAY_1,
        (day) => ({ ...day, title: 'New' }),
      )
      await merge(app.db, incoming, { [DAY_1]: 'keep-existing' })

      expect(rowOf(await app.tables(), 'pins', 'day-pin')).toEqual(
        rowOf(before, 'pins', 'day-pin'),
      )
    },
  )

  it('moves a pin of a day that has no other change', async () => {
    const day = rowOf(before, 'pins', 'day-pin')['day_id'] as string
    const map = {
      pins: [
        {
          id: 'day-pin',
          trip_id: TRIP,
          source: 'user' as const,
          day_id: day,
          sort_order: 0,
          location: { lat: 50, lng: 2 },
          poi_data: null,
          created_at: '',
          updated_at: '',
        },
      ],
      tile_regions: [],
      poi_cache: {},
    }
    const incoming = changeTrip(readSampleFolder(), { map })
    const changed = changeDay(incoming, DAY_1, (d) => ({ ...d, title: 'New' }))
    await merge(app.db, changed, { [DAY_1]: 'keep-existing' })
    expect(await app.tables().then((t) => rowOf(t, 'pins', 'day-pin'))).toEqual(
      rowOf(before, 'pins', 'day-pin'),
    )

    await merge(app.db, incoming)
    expect(rowOf(await app.tables(), 'pins', 'day-pin')).toMatchObject({
      lat: 50,
      day_id: day,
    })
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
    const parts = ['booking_item_links', 'pins']
    expect(pick(after, parts)).toEqual(pick(before, parts))
    // The routes stay, and the route layer computes them again.
    expect(after['routes'].filter((row) => row['trip_id'] === TRIP)).toEqual(
      before['routes']
        .filter((row) => row['trip_id'] === TRIP)
        .map((row) => ({ ...row, stale: 1 })),
    )
    expect(after['items']).toHaveLength(before['items'].length)
  })

  it('removes one of two old days that share a date', async () => {
    await app.db.execute(
      `UPDATE days SET date = '${DAY_1}' WHERE date = '${DAY_2}'`,
    )
    const folder = withoutBookings(readSampleFolder())
    await replace(folder)

    const days = (await app.tables())['days'].filter(
      (day) => day['trip_id'] === TRIP,
    )
    expect(days.map((day) => day['date']).sort()).toEqual(
      folder.days.map((day) => day.date),
    )
    expect(await app.rowsWithoutParent()).toEqual({})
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

describe('A trip with a broken map block still exports', () => {
  // The files hold the time of the save, and the test compares whole files.
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: 0 }))
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const place = { fsq_id: 'a', name: 'A', categories: [], fetched_at: '' }
  const pin = { id: 'p', source: 'poi', location: { lat: 1, lng: 2 } }
  const blocks: Array<[string, Record<string, unknown>]> = [
    ['without lists', {}],
    ['without tile regions', { pins: [pin] }],
    ['with a number as the day of a pin', { pins: [{ ...pin, day_id: 5 }] }],
    ['with a place without categories', { pins: [{ ...pin, poi_data: {} }] }],
    [
      'with unreadable entries',
      {
        pins: [{ ...pin, poi_data: { ...place, tips: 'many' } }],
        tile_regions: [{ id: 'r', bbox: 'here' }],
        poi_cache: { good: place, bad: { name: 'B' }, worse: null },
      },
    ],
  ]

  /** The parsed export, because the order of the blocks does not matter. */
  const exportTrip = async (db: ISqliteAdapter) => {
    const { files } = await new ExportService((slug) =>
      new TripRepository(db).findWithEverything(slug),
    ).exportTrip(TRIP)
    return parseFolder(new Map(files)).data
  }

  it.each(blocks)('%s', async (_name, map) => {
    const app = await openAppDatabase()
    const { serializeFolder } = await import('@/lib/trkip-format')
    const broken: Record<string, unknown> = { map }
    const folder = changeTrip(readSampleFolder(), broken)
    const files = serializeFolder(folder)
    expect((await importService(app.db).importTrip(files)).status).toBe(
      'success',
    )
    const first = await exportTrip(app.db)

    // A merge saves the block again.
    await merge(app.db, folder)
    expect(await exportTrip(app.db)).toEqual(first)

    // An older version saved the block as it was in the file.
    await app.db.execute('UPDATE trips SET extra_fields = ? WHERE id = ?', [
      JSON.stringify(broken),
      TRIP,
    ])
    expect(await exportTrip(app.db)).toEqual(first)
  })
})
