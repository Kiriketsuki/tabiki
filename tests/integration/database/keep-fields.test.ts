// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import type { Booking, Item, TripFolder } from '@/lib/trkip-format'
import type { DayResolution } from '@/domains/trip-data/types/import-types'
import {
  applyMergePlan,
  computeMergePlan,
} from '@/domains/trip-data/services/merge-service'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import {
  openAppDatabase,
  readSampleFiles,
  type AppDatabase,
} from '@test/helpers/app-database'
import {
  importService,
  readSampleFolder,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

// The person chooses the stops, so a chosen stop becomes what the file says. For
// all other rows, a field that the file does not hold stays, and an empty field
// clears the saved one. Fields that belong together change together.

type Fields = Record<string, unknown>
type Tables = Record<string, SqliteAdapterRow[]>

const DAY_1 = '2027-05-10'
const FLIGHT = 'sample-flight-out'
const STOP = 'arrive-lisbon'

async function merge(db: ISqliteAdapter, incoming: TripFolder): Promise<void> {
  const existing = await new TripRepository(db).findWithEverything(TRIP)
  if (!existing) throw new Error('The trip is gone.')
  const plan = computeMergePlan(incoming, existing)
  const takeAll = plan.conflictingDays.map((day): [string, DayResolution] => [
    day.date,
    'take-incoming',
  ])
  await applyMergePlan(plan, new Map(takeAll), db)
}

const changeTrip = (folder: TripFolder, change: Fields): TripFolder => ({
  ...folder,
  trip: { ...folder.trip, ...change },
})

const changeStop = (folder: TripFolder, stop: Fields): TripFolder => ({
  ...folder,
  days: folder.days.map((day) => ({
    ...day,
    items: day.items.map((item) =>
      item.id === STOP ? (stop as unknown as Item) : item,
    ),
  })),
})

const withBooking = (folder: TripFolder, booking: Fields): TripFolder =>
  changeTrip(folder, { bookings: [booking as unknown as Booking] })

describe('A merge changes only the fields of the file', () => {
  let app: AppDatabase
  let before: Tables

  const find = (tables: Tables, table: string, id: string) =>
    tables[table].find((row) => row['id'] === id) as SqliteAdapterRow

  /** The fields of a row that the import changed. */
  async function changes(table: string, id: string): Promise<Fields> {
    const row = find(await app.tables(), table, id)
    const old = find(before, table, id)
    return Object.fromEntries(
      Object.entries(row).filter(
        ([key, value]) => key !== 'updated_at' && value !== old[key],
      ),
    )
  }

  beforeEach(async () => {
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
    await app.db.executeBatch([
      {
        sql: `UPDATE bookings SET notes = 'Window seat' WHERE id = '${FLIGHT}'`,
      },
      {
        sql: `UPDATE booking_attachments SET thumbnail_path = 'thumb.png' WHERE id = 'ticket'`,
      },
      { sql: `UPDATE trips SET status = 'active' WHERE id = '${TRIP}'` },
      {
        sql: `UPDATE items SET location_address = 'Terminal 1', extra_fields = '{"gate":"A1"}' WHERE id = '${STOP}'`,
      },
      {
        sql: `UPDATE destinations SET extra_fields = '{"hotel":"near"}' WHERE name = 'Lisbon' AND trip_id = '${TRIP}'`,
      },
      {
        sql: `UPDATE pins SET address = 'Rossio', poi_data = '{"fsq_id":"k","name":"Kiosk","categories":[],"fetched_at":""}' WHERE id = 'day-pin'`,
      },
    ])
    before = await app.tables()
  })

  afterEach(() => vi.unstubAllGlobals())

  async function importAgain(trip: string, day: string) {
    const files = readSampleFiles()
      .set('trip.trkip', trip)
      .set('day-1.trkip', day)
    const result = await importService(app.db).importTrip(files)
    if (result.status !== 'conflict')
      throw new Error('Expected a second import')
    await merge(app.db, result.incoming)
    return app.tables()
  }

  it.each([true, false])(
    'keeps both saved values when one of a pair fails, first field %s',
    async (first) => {
      const files = readSampleFiles()
      const trip = files
        .get('trip.trkip')!
        .replace(
          'cost_amount: 240',
          first ? 'cost_amount: [240, 300]' : 'cost_amount: 300',
        )
        .replace(
          'cost_currency: EUR',
          first ? 'cost_currency: SGD' : 'cost_currency: [[EUR]]',
        )
        .replace(
          "date_start: '2027-05-10'",
          first ? 'date_start: [[x]]' : "date_start: '2027-05-08'",
        )
        .replace(
          "date_end: '2027-05-10'",
          first ? "date_end: '2027-05-12'" : 'date_end: [[x]]',
        )
        .replace('lat: 38.7223', first ? 'lat: [1, 2]' : 'lat: 41')
        .replace('lng: -9.1393', first ? 'lng: -8.6' : 'lng: [3, 4]')
        .replace('EXAMPLE1', '[ABC, DEF]')
      const day = files
        .get('day-1.trkip')!
        .replace('amount: 200', 'amount: [200, 300]')
        .replace('duration: 40', 'duration: [40, 50]')
        .replace('category: train', 'category: {bad: train}')
        .replace('lat: 38.7139', 'lat: [1, 2]')
        .replace('lng: -9.1394', 'lng: -8.6')
        .replace("time_end: '11:00'", "time_end: '11:05'")
      const rows = await importAgain(trip, day)
      expect(find(rows, 'bookings', FLIGHT)).toMatchObject({
        confirmation_code: 'ABC, DEF',
        cost_amount: 240,
        cost_currency: 'EUR',
        date_start: DAY_1,
        date_end: DAY_1,
      })
      expect(
        rows.destinations.find((row) => row.name === 'Lisbon'),
      ).toMatchObject({
        lat: 38.7223,
        lng: -9.1393,
      })
      expect(find(rows, 'items', 'metro-to-hotel')).toMatchObject({
        time_end: '11:05',
        duration: 40,
        category: 'train',
        cost_amount: 200,
        cost_currency: 'EUR',
        location_lat: 38.7139,
        location_lng: -9.1394,
      })
    },
  )

  it('still applies a new price, explicit clears and an omitted stop price', async () => {
    const files = readSampleFiles()
    const trip = files
      .get('trip.trkip')!
      .replace('cost_amount: 240', 'cost_amount: 320')
      .replace("date_end: '2027-05-10'", 'date_end: null')
      .replace('EXAMPLE1', 'null')
    const day = files
      .get('day-1.trkip')!
      .replace('duration: 40', 'duration: null')
      .replace('    cost:\n      amount: 200\n      currency: EUR\n', '')
    const rows = await importAgain(trip, day)
    expect(find(rows, 'bookings', FLIGHT)).toMatchObject({
      confirmation_code: null,
      cost_amount: 320,
      cost_currency: 'EUR',
      date_start: DAY_1,
      date_end: null,
    })
    expect(find(rows, 'items', 'metro-to-hotel')).toMatchObject({
      duration: null,
      cost_amount: null,
      cost_currency: null,
    })
  })

  it('keeps an unreadable pin name and changes the address from the same file', async () => {
    const files = readSampleFiles()
    const trip = files.get('trip.trkip')!.replace(
      'bookings:',
      `map:
  pins:
    - id: day-pin
      source: user
      location: { lat: 38.7, lng: -9.1, name: { place: 5 }, address: [Rossio, Square] }
bookings:`,
    )
    const rows = await importAgain(trip, files.get('day-1.trkip')!)
    expect(find(rows, 'pins', 'day-pin')).toMatchObject({
      name: 'Kiosk',
      address: 'Rossio, Square',
    })
  })

  it('booking: absent fields stay, empty fields go', async () => {
    const folder = readSampleFolder()
    await merge(
      app.db,
      withBooking(folder, { id: FLIGHT, type: 'flight', name: 'New name' }),
    )
    expect(await changes('bookings', FLIGHT)).toEqual({ name: 'New name' })

    await merge(
      app.db,
      withBooking(folder, {
        id: FLIGHT,
        type: 'flight',
        name: 'New name',
        confirmation_code: null,
        provider: '',
        details: { seat: '12A' },
      }),
    )
    const { extra_fields: extra, ...rest } = await changes('bookings', FLIGHT)
    expect(rest).toEqual({
      name: 'New name',
      confirmation_code: null,
      provider: '',
    })
    expect(JSON.parse(String(extra))).toMatchObject({
      details: { airline: 'Example Air', seat: '12A' },
    })
  })

  it('booking: an amount and its currency change together, and so do dates', async () => {
    const flight = { id: FLIGHT, type: 'flight', name: 'Flight to Lisbon' }
    await merge(
      app.db,
      withBooking(readSampleFolder(), {
        ...flight,
        cost_currency: 'USD',
        date_start: '2027-05-09',
        details: { arrival_time: '2027-05-10T10:00' },
      }),
    )
    const { extra_fields: extra, ...rest } = await changes('bookings', FLIGHT)
    expect(rest).toEqual({
      cost_amount: null,
      cost_currency: 'USD',
      date_start: '2027-05-09',
      date_end: null,
    })
    expect(JSON.parse(String(extra))).toEqual({
      details: {
        airline: 'Example Air',
        flight_number: 'EX101',
        arrival_time: '2027-05-10T10:00',
      },
    })
  })

  it('booking: an empty list of attachments deletes nothing', async () => {
    const flight = { id: FLIGHT, type: 'flight', name: 'Flight to Lisbon' }
    await merge(
      app.db,
      withBooking(readSampleFolder(), { ...flight, attachments: [] }),
    )
    expect((await app.tables())['booking_attachments']).toEqual(
      before['booking_attachments'],
    )
  })

  it('attachment: absent fields stay', async () => {
    await merge(
      app.db,
      withBooking(readSampleFolder(), {
        id: FLIGHT,
        type: 'flight',
        name: 'Flight to Lisbon',
        attachments: [
          {
            id: 'ticket',
            kind: 'document',
            filename: 'new.pdf',
            mime_type: 'application/pdf',
            file_path: 'sample-flight-out/ticket.pdf',
            size_bytes: 3,
          },
        ],
      }),
    )
    expect(await changes('booking_attachments', 'ticket')).toEqual({
      filename: 'new.pdf',
    })
  })

  const EMPTY_STOP = {
    time_start: null,
    time_end: null,
    duration: null,
    category: null,
    booked: null,
    cost_amount: null,
    cost_currency: null,
    extra_fields: null,
  }
  const NO_PLACE = {
    location_name: null,
    location_address: null,
    location_lat: null,
    location_lng: null,
  }
  const sameStop = {
    id: STOP,
    type: 'transport',
    name: 'Arrive in Lisbon on EX101',
  }

  it('stop: becomes what the file says, and only the place can stay', async () => {
    const folder = readSampleFolder()
    await merge(app.db, changeStop(folder, sameStop))
    expect(await changes('items', STOP)).toEqual(EMPTY_STOP)
    const parts = ['booking_item_links', 'booking_attachments']
    const after = await app.tables()
    for (const part of parts) expect(after[part]).toEqual(before[part])
    expect(after['routes'].map((route) => route['id'])).toEqual(
      before['routes'].map((route) => route['id']),
    )

    await merge(app.db, changeStop(folder, { ...sameStop, name: 'Landing' }))
    expect(await changes('items', STOP)).toEqual({
      ...EMPTY_STOP,
      ...NO_PLACE,
      name: 'Landing',
    })
  })

  it('stop: a place of the file counts as a whole', async () => {
    await merge(
      app.db,
      changeStop(readSampleFolder(), {
        ...sameStop,
        location: { name: 'Lisbon Airport' },
      }),
    )
    // The name of the place is the same, so only its other parts change.
    const { location_address, location_lat, location_lng } = NO_PLACE
    expect(await changes('items', STOP)).toEqual({
      ...EMPTY_STOP,
      location_address,
      location_lat,
      location_lng,
    })
  })

  it('stop: does not take its place along to another day', async () => {
    const folder = readSampleFolder()
    const [first, ...others] = folder.days
    const lastDay = others[others.length - 1]
    await merge(app.db, {
      ...folder,
      days: [
        { ...first, items: first.items.filter((item) => item.id !== STOP) },
        ...others.map((day) =>
          day === lastDay
            ? { ...day, items: [...day.items, sameStop as unknown as Item] }
            : day,
        ),
      ],
    })
    expect(await changes('items', STOP)).toMatchObject(NO_PLACE)
  })

  it('day: absent title, cities and text stay', async () => {
    const folder = readSampleFolder()
    const day = before['days'].find(
      (row) => row['trip_id'] === TRIP && row['date'] === DAY_1,
    ) as SqliteAdapterRow
    await app.db.execute(`UPDATE days SET body = 'My text' WHERE id = ?`, [
      day['id'],
    ])
    before = await app.tables()
    const bare = (change: Fields): TripFolder => ({
      ...folder,
      days: folder.days.map((source) =>
        source.date === DAY_1
          ? { ...source, title: undefined, cities: undefined, ...change }
          : source,
      ),
    })
    await merge(app.db, bare({}))
    expect(await changes('days', String(day['id']))).toEqual({})

    await merge(app.db, bare({ title: null, cities: [] }))
    expect(await changes('days', String(day['id']))).toEqual({
      title: null,
      cities: '[]',
    })
  })

  it('trip and destinations: absent fields stay', async () => {
    const folder = changeTrip(readSampleFolder(), {
      bookings: undefined,
      status: undefined,
      body: '',
    })
    const lisbon = before['destinations'].find(
      (row) => row['name'] === 'Lisbon',
    ) as SqliteAdapterRow
    await merge(
      app.db,
      changeTrip(folder, {
        destinations: [{ name: 'Lisbon', lat: 38.7, lng: -9.1 }],
      }),
    )
    expect(await changes('trips', TRIP)).toEqual({})
    expect(await changes('destinations', String(lisbon['id']))).toEqual({
      lat: 38.7,
      lng: -9.1,
    })
  })

  it('pin: its place comes from the file, other absent fields stay', async () => {
    const folder = readSampleFolder()
    const pin = { id: 'day-pin', source: 'user', location: { lat: 5, lng: 6 } }
    const map = (change: Fields): Fields => ({
      map: { pins: [{ ...pin, ...change }] },
    })
    await merge(app.db, changeTrip(folder, map({})))
    const place = { lat: 5, lng: 6, name: null, address: null }
    expect(await changes('pins', 'day-pin')).toEqual(place)

    await merge(
      app.db,
      changeTrip(
        folder,
        map({
          day_id: null,
          poi_data: null,
        }),
      ),
    )
    expect(await changes('pins', 'day-pin')).toEqual({
      ...place,
      day_id: null,
      poi_data: null,
    })
  })

  it('map: a saved place stays when the merge does not take its pin', async () => {
    const place = (id: string) => ({
      fsq_id: id,
      name: id,
      categories: [],
      fetched_at: '',
    })
    const folder = readSampleFolder()
    const cache = { mine: place('mine'), theirs: place('theirs') }
    await merge(
      app.db,
      changeTrip(folder, { map: { pins: [], poi_cache: cache } }),
    )
    // The pin "other-pin" belongs to another trip, so the merge leaves it out.
    const pin = { id: 'other-pin', source: 'poi', location: { lat: 1, lng: 2 } }
    await merge(
      app.db,
      changeTrip(folder, {
        map: {
          pins: [{ ...pin, poi_data: place('theirs') }],
          poi_cache: cache,
        },
      }),
    )
    const extra = find(await app.tables(), 'trips', TRIP)['extra_fields']
    expect(JSON.parse(String(extra))).toMatchObject({
      map: { poi_cache: cache },
    })
  })

  it('pin: a day that the trip does not have changes nothing', async () => {
    const pin = { id: 'day-pin', source: 'user', location: { lat: 5, lng: 6 } }
    for (const day of [`${TRIP}/2030-01-01-old`, 'unknown', 5]) {
      await merge(
        app.db,
        changeTrip(readSampleFolder(), {
          map: { pins: [{ ...pin, day_id: day }] },
        }),
      )
      expect(await changes('pins', 'day-pin')).not.toHaveProperty('day_id')
    }
  })

  it('map: pins that are not a list change nothing', async () => {
    await merge(
      app.db,
      changeTrip(readSampleFolder(), { map: { pins: { id: 'day-pin' } } }),
    )
    expect((await app.tables())['pins']).toEqual(before['pins'])
  })

  it('tags: a list that the app cannot read changes nothing', async () => {
    const tags = async () => (await app.tables())['trip_tags']
    for (const broken of [[123], ['good', 5], 'beach', {}]) {
      await merge(app.db, changeTrip(readSampleFolder(), { tags: broken }))
      expect(await tags()).toEqual(before['trip_tags'])
    }
    await merge(app.db, changeTrip(readSampleFolder(), { tags: [] }))
    expect(await tags()).toEqual([{ trip_id: 'other-trip', tag: 'other' }])
  })

  it('map: absent areas and places stay', async () => {
    const region = { id: 'area', bbox: [1, 2, 3, 4], name: 'Lisbon' }
    const place = { fsq_id: 'a', name: 'A', categories: [], fetched_at: '' }
    const folder = readSampleFolder()
    await merge(
      app.db,
      changeTrip(folder, {
        map: { pins: [], tile_regions: [region], poi_cache: { a: place } },
      }),
    )
    await merge(
      app.db,
      changeTrip(folder, {
        map: { pins: [], poi_cache: { b: { ...place, name: 'B' } } },
      }),
    )
    const extra = find(await app.tables(), 'trips', TRIP)['extra_fields']
    expect(JSON.parse(String(extra))).toMatchObject({
      map: {
        tile_regions: [region],
        poi_cache: { a: place, b: { name: 'B' } },
      },
    })
  })

  it('links: a stop of another trip never gets a link', async () => {
    const folder = readSampleFolder()
    const flight = { id: FLIGHT, type: 'flight', name: 'Flight to Lisbon' }
    const links = async () => (await app.tables())['booking_item_links']

    await merge(
      app.db,
      withBooking(folder, { ...flight, item_ids: ['other-stop-1'] }),
    )
    expect(await links()).toEqual(before['booking_item_links'])

    await merge(
      app.db,
      withBooking(folder, {
        ...flight,
        item_ids: ['other-stop-1', 'drop-bags'],
      }),
    )
    expect(
      (await links()).filter((link) => link['booking_id'] === FLIGHT),
    ).toEqual([{ booking_id: FLIGHT, item_id: 'drop-bags' }])

    await merge(app.db, withBooking(folder, { ...flight, item_ids: [] }))
    expect(
      (await links()).filter((link) => link['booking_id'] === FLIGHT),
    ).toEqual([])
  })

  it('budget: another currency without all amounts keeps the saved budget', async () => {
    const folder = readSampleFolder()
    const budget = (categories: Fields[]): Fields => ({
      budget: { home_currency: 'EUR', total_amount: 2000, categories },
    })
    const food = { category: 'food', allocated_amount: 200 }
    const hotels = { category: 'hotels', allocated_amount: 400 }
    const saved = () =>
      app
        .tables()
        .then((tables) => [tables['budget_plans'], tables['budget_categories']])
    const old = [before['budget_plans'], before['budget_categories']]

    await merge(app.db, changeTrip(folder, budget([])))
    expect(await saved()).toEqual(old)
    await merge(app.db, changeTrip(folder, budget([food])))
    expect(await saved()).toEqual(old)

    await merge(app.db, changeTrip(folder, budget([food, hotels])))
    expect(await changes('budget_plans', 'plan')).toEqual({
      home_currency: 'EUR',
      total_amount: 2000,
    })
    expect(await changes('budget_categories', 'plan-food')).toEqual({
      allocated_amount: 200,
      currency: 'EUR',
    })
  })

  const booking = { id: 'b', type: 'generic', name: 'B' }
  const file = { id: 'f', kind: 'photo', filename: 'f', file_path: 'b/f' }
  const spend = { category: 'food', allocated_amount: 1 }
  const duplicates: Array<[string, Fields]> = [
    ['booking "b"', { bookings: [booking, { ...booking, name: 'C' }] }],
    [
      'file "f"',
      {
        bookings: [
          { ...booking, attachments: [file] },
          { ...booking, id: 'c', attachments: [file] },
        ],
      },
    ],
    [
      'budget category "food"',
      {
        budget: {
          home_currency: 'SGD',
          total_amount: 1,
          categories: [spend, spend],
        },
      },
    ],
    ['place "p"', { map: { pins: [{ id: 'p' }, { id: 'p' }] } }],
  ]

  it.each(duplicates)(
    'refuses a file with the %s twice',
    async (name, change) => {
      const batch = vi.spyOn(app.db, 'executeBatch')
      await expect(
        merge(app.db, changeTrip(readSampleFolder(), change)),
      ).rejects.toThrow(`The trip file holds the ${name} twice`)
      expect(batch).not.toHaveBeenCalled()
      expect(await app.tables()).toEqual(before)
    },
  )
})

describe('A merge after the trip changed in another tab', () => {
  const CHANGED = 'This trip changed. Open the file again.'
  const moves: Array<[string, string]> = [
    ['a stop', `UPDATE items SET day_id = 'other-day' WHERE id = '${STOP}'`],
    [
      'a booking',
      `UPDATE bookings SET trip_id = 'other-trip' WHERE id = '${FLIGHT}'`,
    ],
    [
      'a pin',
      `UPDATE pins SET trip_id = 'other-trip', day_id = NULL WHERE id = 'day-pin'`,
    ],
    [
      'the budget',
      `UPDATE budget_plans SET trip_id = 'third-trip' WHERE id = 'plan'`,
    ],
    ['an edit', `UPDATE items SET name = 'Edited' WHERE id = 'drop-bags'`],
    ['a deleted trip', `DELETE FROM trips WHERE id = '${TRIP}'`],
  ]
  let app: AppDatabase

  beforeEach(async () => {
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
    await app.db.execute(
      `INSERT INTO trips SELECT 'third-trip', format_version, name, start_date, end_date,
         home_currency, status, body, extra_fields, created_at, updated_at
       FROM trips WHERE id = 'other-trip'`,
    )
  })

  afterEach(() => vi.unstubAllGlobals())

  /** A file that writes to each kind of row. */
  function fullChange(): TripFolder {
    const folder = readSampleFolder()
    const flight = folder.trip.bookings?.[0] as Booking
    return changeTrip(
      {
        ...folder,
        days: folder.days.map((day) => ({ ...day, title: 'From the file' })),
      },
      {
        tags: ['from the file'],
        bookings: [{ ...flight, name: 'From the file' }],
        budget: {
          home_currency: 'SGD',
          total_amount: 1,
          categories: [{ category: 'food', allocated_amount: 1 }],
        },
        map: {
          pins: [
            { id: 'day-pin', source: 'user', location: { lat: 1, lng: 1 } },
          ],
        },
      },
    )
  }

  const load = async () => {
    const trip = await new TripRepository(app.db).findWithEverything(TRIP)
    if (!trip) throw new Error('The trip is gone.')
    return trip
  }

  it.each(moves)('writes nothing after %s', async (_name, sql) => {
    const preview = await load()
    const plan = computeMergePlan(fullChange(), preview)
    const takeAll = new Map(
      plan.conflictingDays.map((day): [string, DayResolution] => [
        day.date,
        'take-incoming',
      ]),
    )
    await app.db.execute(sql)
    const before = await app.tables()

    await expect(applyMergePlan(plan, takeAll, app.db)).rejects.toThrow(CHANGED)
    expect(await app.tables()).toEqual(before)
  })

  it('writes when nothing changed', async () => {
    const plan = computeMergePlan(fullChange(), await load())
    await applyMergePlan(plan, new Map(), app.db)
    expect((await load()).tags).toEqual(['from the file'])
  })
})
