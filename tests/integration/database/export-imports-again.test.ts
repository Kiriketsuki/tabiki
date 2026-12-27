// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type { PersistedPin } from '@/domains/map/models/persisted'
import type { PersistedTrip } from '@/domains/trip/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import { MAX_EXTRA_FIELDS_BYTES } from '@/shared/db/extraFields'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { DayRepository } from '@/domains/trip/repositories/DayRepository'
import { DestinationRepository } from '@/domains/trip/repositories/DestinationRepository'
import { TripTagRepository } from '@/domains/trip/repositories/TripTagRepository'
import { ItemRepository } from '@/domains/itinerary/repositories/ItemRepository'
import { BookingRepository } from '@/domains/booking/repositories/BookingRepository'
import { BudgetPlanRepository } from '@/domains/budget/repositories/BudgetPlanRepository'
import { pinToRow } from '@/domains/map/mappers/pin-row-fns'
import { buildInsert } from '@/domains/trip-data/builders/statement-builder'
import { ExportService } from '@/domains/trip-data/services/export-service'
import { openAppDatabase } from '@test/helpers/app-database'
import {
  importService,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

// Rule: a file that the app exports always imports again.

const NOW = '2027-01-01T00:00:00.000Z'

async function exportTrip(
  db: ISqliteAdapter,
  slug = TRIP,
): Promise<Map<string, string>> {
  const trips = new TripRepository(db)
  const result = await new ExportService((id) =>
    trips.findWithEverything(id),
  ).exportTrip(slug)
  return new Map(result.files)
}

/** Imports the files on an empty device and returns that device. */
async function importOnNewDevice(files: Map<string, string>) {
  const target = await openAppDatabase()
  const result = await importService(target.db).importTrip(files)
  expect(result.status).toBe('success')
  // An unknown field stays, and the app says so. All else needs no warning.
  expect(
    result.warnings.filter((warning) => warning.code !== 'UNKNOWN_FIELD'),
  ).toEqual([])
  return target
}

const extraBytes = async (db: ISqliteAdapter): Promise<number> => {
  const [row] = await db.execute(
    'SELECT length(extra_fields) AS n FROM trips WHERE id = ?',
    [TRIP],
  )
  return Number(row['n'] ?? 0)
}

/** A place with all that the place search can return. */
const makePin = (index: number): PersistedPin => ({
  id: `pin-${index}`,
  trip_id: TRIP,
  source: 'poi',
  day_id: null,
  sort_order: index,
  location: {
    lat: 38 + index / 1000,
    lng: -9,
    name: `Place ${index}`,
    address: `Example Street ${index}, 1000-001 Lisbon`,
    place_id: `place-${index}`,
  },
  poi_data: {
    fsq_id: `place-${index}`,
    name: `Place ${index}`,
    categories: [
      {
        id: 13065,
        name: 'Restaurant',
        icon_url: 'https://example.com/icon.png',
      },
    ],
    rating: 8.4,
    price: 2,
    photo_url: `https://example.com/photos/${index}.jpg`,
    tips_count: 10,
    tips: Array.from({ length: 10 }, (_, tip) => ({
      id: `tip-${tip}`,
      text: 'A made-up tip about the food and the view. '.repeat(20),
      created_at: NOW,
    })),
    fetched_at: NOW,
  },
  created_at: NOW,
  updated_at: NOW,
})

describe('An exported trip imports again', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(NOW) }))
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('with 200 pins, map areas and a place cache', async () => {
    const source = await openAppDatabase()
    await saveFullSampleTrip(source.db)
    // One step for all pins, because the test is about the export and the import.
    await source.db.executeBatch(
      Array.from({ length: 200 }, (_, index) =>
        buildInsert('pins', pinToRow(makePin(index))),
      ),
    )
    const region = {
      id: 'area',
      trip_id: TRIP,
      name: 'Lisbon',
      bbox: [-9.3, 38.6, -9, 38.9],
      zoom_min: 8,
      zoom_max: 14,
      pmtiles_url: 'https://example.com/lisbon.pmtiles',
      bytes_estimate: 1000,
      status: 'ready',
      downloaded_at: null,
      expires_at: NOW,
    }
    const cached = { ...makePin(999).poi_data, name: 'Not a pin' }
    const trips = new TripRepository(source.db)
    const trip = (await trips.findById(TRIP)) as PersistedTrip
    await trips.update({
      ...trip,
      map: { pins: [], tile_regions: [region], poi_cache: { extra: cached } },
    })
    const before = await extraBytes(source.db)
    const files = await exportTrip(source.db)

    const target = await importOnNewDevice(files)
    const tables = await target.tables()
    expect(tables['pins']).toHaveLength(202)
    // The import saves nothing twice, so the next export cannot grow.
    expect(await extraBytes(target.db)).toBeLessThanOrEqual(before)

    const again = await exportTrip(target.db)
    for (const text of ['pmtiles_url', 'Not a pin', 'Place 199']) {
      expect(again.get('trip.trkip')).toContain(text)
    }
    expect((await importOnNewDevice(again)).storage).toBeDefined()
    // The file has 2 MB, and this test reads it twice and writes it twice.
  }, 20_000)

  it('with unknown fields that almost fill their room', async () => {
    const source = await openAppDatabase()
    await saveFullSampleTrip(source.db)
    const trips = new TripRepository(source.db)
    const trip = (await trips.findById(TRIP)) as PersistedTrip
    const room = MAX_EXTRA_FIELDS_BYTES - 200
    await trips.update({ ...trip, diary: 'x'.repeat(room) })

    const target = await importOnNewDevice(await exportTrip(source.db))
    expect((await target.tables())['pins']).toHaveLength(2)
  })

  it('without a tag or a budget that the person deleted', async () => {
    const source = await openAppDatabase()
    await saveFullSampleTrip(source.db)
    const target = await importOnNewDevice(await exportTrip(source.db))
    const [plan] = (await target.tables())['budget_plans']
    await new BudgetPlanRepository(target.db).delete(String(plan['id']))
    await new TripTagRepository(target.db).replaceForTrip(TRIP, [])

    const text = (await exportTrip(target.db)).get('trip.trkip')
    expect(text).not.toMatch(/^budget:/m)
    expect(text).not.toMatch(/^tags:/m)
  })

  it('without days, stops and destinations', async () => {
    const source = await openAppDatabase()
    await new TripRepository(source.db).create({
      id: 'bare',
      slug: 'bare',
      format_version: '1.0',
      name: 'Bare',
      start_date: '2027-05-10',
      end_date: '2027-05-10',
      home_currency: 'SGD',
      status: 'planning',
      body: '',
      created_at: '',
      updated_at: '',
    })
    const target = await importOnNewDevice(await exportTrip(source.db, 'bare'))
    expect((await target.tables())['trips']).toHaveLength(1)
  })

  const texts: Array<[string, string]> = [
    ['a line of dashes', 'One\n---\nTwo'],
    ['a text that starts with dashes', '---\ntype: trip\n---\n'],
    ['signs of YAML', '- a: "b" # {c} [d] & *e | > % @ `f` !g'],
    ['a colon and quotes', 'It\'s: "here"'],
    ['a number', '12345'],
    ['a date', '2027-05-10'],
    ['yes', 'yes'],
    ['null', 'null'],
    ['a tilde', '~'],
    ['spaces around', '  text  '],
    ['many lines', 'One\n\n\n  Two\r\nThree\n'],
    ['a tab', 'a\tb'],
    ['other letters', 'São João 東京 مرحبا 🧳'],
    ['a long text', 'Long text. '.repeat(2000)],
  ]

  it.each(texts)('with %s in each text', async (_name, text) => {
    const source = await openAppDatabase()
    const slug = 'made-in-the-app'
    const { db } = source
    await new TripRepository(db).create({
      id: slug,
      slug,
      format_version: '1.0',
      name: text,
      start_date: '2027-05-10',
      end_date: '2027-05-11',
      home_currency: 'SGD',
      status: 'planning',
      body: text,
      diary: text,
      created_at: '',
      updated_at: '',
    })
    await new DestinationRepository(db).create({
      id: 'destination',
      trip_id: slug,
      name: text,
      lat: 1,
      lng: 2,
      country: text,
      sort_order: 0,
    })
    const day: PersistedDay = {
      id: 'day-made-by-the-app',
      trip_id: slug,
      format_version: '1.0',
      date: '2027-05-10',
      day_number: 1,
      title: text,
      cities: [text],
      body: text,
    }
    await new DayRepository(db).create(day)
    await new ItemRepository(db).create({
      id: 'stop',
      day_id: day.id,
      type: 'activity',
      name: text,
      category: text,
      sort_order: 0,
      location: { name: text, address: text, lat: 1, lng: 2 },
      notes: text,
    } as PersistedItem)
    await new BookingRepository(db).create({
      id: 'booking',
      trip_id: slug,
      type: 'restaurant',
      status: 'pending',
      name: text,
      confirmation_code: text,
      provider: text,
      notes: text,
      details: {
        restaurant_name: text,
        reservation_time: '',
        party_size: 1,
        dietary_notes: text,
      },
      created_at: NOW,
      updated_at: NOW,
    } as PersistedBooking)
    await new TripTagRepository(db).replaceForTrip(slug, [text])
    const before = await source.tables()

    const files = await exportTrip(db, slug)
    const target = await openAppDatabase()
    const result = await importService(target.db).importTrip(files)
    expect(result.status).toBe('success')

    const after = await target.tables()
    // The import gives new IDs to days and destinations.
    const plain = (tables: typeof after) =>
      Object.fromEntries(
        Object.entries(tables).map(([name, rows]) => [
          name,
          rows.map((row) =>
            Object.fromEntries(
              Object.entries(row).filter(
                ([key]) =>
                  !['day_id', 'created_at', 'updated_at'].includes(key) &&
                  !(key === 'id' && ['days', 'destinations'].includes(name)),
              ),
            ),
          ),
        ]),
      )
    expect(plain(after)).toEqual(plain(before))
  })
})
