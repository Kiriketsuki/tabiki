// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { changeTrip } from '@/domains/itinerary/services/change-trip'
import { scaffoldDays } from '@/domains/itinerary/services/scaffoldDays'
import { addDaysISO, daysBetweenISO } from '@/domains/itinerary/utils/date-iso'
import { PinRepository } from '@/domains/map/repositories/PinRepository'
import { DayRepository } from '@/domains/trip/repositories/DayRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { ExportService } from '@/domains/trip-data/services/export-service'
import {
  applyMergePlan,
  computeMergePlan,
} from '@/domains/trip-data/services/merge-service'
import { pinDate } from '@/domains/trip-data/mappers/pin-day'
import { parseFolder } from '@/lib/trkip-format'
import { openAppDatabase } from '@test/helpers/app-database'
import { importService } from '@test/helpers/full-sample-trip'

const SLUG = 'made-in-the-app'
const FIRST = '2027-05-10'
const SECOND = '2027-05-11'

async function exportTrip(db: ISqliteAdapter): Promise<Map<string, string>> {
  const trips = new TripRepository(db)
  const { files } = await new ExportService((slug) =>
    trips.findWithEverything(slug),
  ).exportTrip(SLUG)
  return new Map(files)
}

/** Returns "pin: date of its day" for each pin. */
async function pinDates(
  db: ISqliteAdapter,
): Promise<Record<string, string | null>> {
  const rows = await db.execute(
    `SELECT pins.id, days.date FROM pins LEFT JOIN days ON days.id = pins.day_id
     ORDER BY pins.id`,
  )
  return Object.fromEntries(
    rows.map((row) => [String(row['id']), row['date'] as string | null]),
  )
}

describe('A pin keeps its day after an export and an import', () => {
  let db: ISqliteAdapter
  const expected = { first: FIRST, none: null, second: SECOND }

  beforeEach(async () => {
    ;({ db } = await openAppDatabase())
    await new TripRepository(db).create({
      id: SLUG,
      slug: SLUG,
      format_version: '1.0',
      name: 'Made in the app',
      start_date: FIRST,
      end_date: SECOND,
      home_currency: 'SGD',
      status: 'planning',
      body: '',
      created_at: '',
      updated_at: '',
    })
    const days = new DayRepository(db)
    await scaffoldDays(
      { tripId: SLUG, startDate: FIRST, endDate: SECOND },
      days,
    )
    const [first, second] = await days.findByTripId(SLUG)
    const pins = new PinRepository(db)
    for (const [id, dayId] of [
      ['first', first.id],
      ['second', second.id],
      ['none', null],
    ] as const) {
      await pins.create({
        id,
        trip_id: SLUG,
        source: 'user',
        day_id: dayId,
        sort_order: null,
        location: { lat: 1, lng: 2 },
        poi_data: null,
        created_at: '',
        updated_at: '',
      })
    }
    expect(await pinDates(db)).toEqual(expected)
  })

  afterEach(() => vi.unstubAllGlobals())

  async function importOnNewDevice(files: Map<string, string>) {
    const target = await openAppDatabase()
    const result = await importService(target.db).importTrip(files)
    expect(result.status).toBe('success')
    return target.db
  }

  it('for days that the app made, and then for imported days', async () => {
    const second = await importOnNewDevice(await exportTrip(db))
    expect(await pinDates(second)).toEqual(expected)

    const third = await importOnNewDevice(await exportTrip(second))
    expect(await pinDates(third)).toEqual(expected)
  })

  it('after the date of an imported day changed', async () => {
    const second = await importOnNewDevice(await exportTrip(db))
    await second.execute(
      `UPDATE days SET date = '2027-05-20' WHERE date = '${FIRST}'`,
    )
    const third = await importOnNewDevice(await exportTrip(second))
    expect(await pinDates(third)).toEqual({ ...expected, first: '2027-05-20' })
  })

  // The first pin is on day 1. The last column holds the dates of both pins.
  it.each([
    ['one day earlier', FIRST, '2027-05-09', '2027-05-10', -1],
    ['one day later', FIRST, '2027-05-11', '2027-05-12', 1],
    ['from December to January', '2027-12-31', '2028-01-01', '2028-01-02', 1],
    ['from January to December', '2028-01-01', '2027-12-31', '2028-01-01', -1],
  ])(
    'after the whole trip moved, %s',
    async (_name, oldStart, start, end, moveBy) => {
      const trips = new TripRepository(db)
      const moveTo = async (from: string, to: string, days: number) => {
        const trip = await trips.findById(SLUG)
        if (!trip) throw new Error('The trip is gone.')
        const moved = { ...trip, start_date: from, end_date: to }
        await changeTrip(db, moved, trip, days)
      }
      if (oldStart !== FIRST) {
        const daysToOldStart = daysBetweenISO(FIRST, oldStart)
        await moveTo(oldStart, addDaysISO(oldStart, 1), daysToOldStart)
      }
      await moveTo(start, end, moveBy)
      const moved = { first: start, none: null, second: end }
      expect(await pinDates(db)).toEqual(moved)

      const second = await importOnNewDevice(await exportTrip(db))
      expect(await pinDates(second)).toEqual(moved)
      const third = await importOnNewDevice(await exportTrip(second))
      expect(await pinDates(third)).toEqual(moved)
    },
  )

  it.each([
    ['the app made', false],
    ['an import made', true],
  ])('on a day that a new start adds to days that %s', async (_name, again) => {
    const source = again ? await importOnNewDevice(await exportTrip(db)) : db
    const trip = await new TripRepository(source).findById(SLUG)
    if (!trip) throw new Error('The trip is gone.')
    await changeTrip(source, { ...trip, start_date: '2027-05-09' }, trip)
    await source.execute(
      `UPDATE pins SET day_id = (SELECT id FROM days WHERE date = '2027-05-09')
       WHERE id = 'none'`,
    )
    const onNewDay = { ...expected, none: '2027-05-09' }
    expect(await pinDates(source)).toEqual(onNewDay)

    const target = await importOnNewDevice(await exportTrip(source))
    expect(await pinDates(target)).toEqual(onNewDay)
  })

  it('in a merge into the same trip', async () => {
    const { data } = parseFolder(await exportTrip(db))
    const existing = await new TripRepository(db).findWithEverything(SLUG)
    if (!data || !existing) throw new Error('The trip is gone.')
    await applyMergePlan(computeMergePlan(data, existing), new Map(), db)
    expect(await pinDates(db)).toEqual(expected)
  })

  it('writes the same file in each export', async () => {
    const files = await exportTrip(db)
    expect(await exportTrip(db)).toEqual(files)
  })

  it('still reads a file of an older version', async () => {
    const files = await exportTrip(db)
    const text = files.get('trip.trkip') ?? ''
    const oldText = text
      .replace(new RegExp(`${SLUG}/${FIRST}-\\S+`), `${SLUG}/${FIRST}-old`)
      .replace(new RegExp(`${SLUG}/${SECOND}-\\S+`), 'id-without-a-date')
    expect(oldText).toContain('id-without-a-date')

    const target = await importOnNewDevice(
      new Map(files).set('trip.trkip', oldText),
    )
    expect(await pinDates(target)).toEqual({ ...expected, second: null })
  })
})

describe('The date in the day ID of a pin', () => {
  it.each([
    ['trip/2027-05-10-abc', 'trip', '2027-05-10'],
    ['old-trip/2027-05-10-abc', 'trip', '2027-05-10'],
    ['europe/lisbon/2027-05-10-abc', 'europe/lisbon', '2027-05-10'],
    ['a/2027-05-12/2027-05-10-abc', 'a/2027-05-12', '2027-05-10'],
    ['trip/no-date', 'trip', null],
    ['2027-05-10', 'trip', null],
    [null, 'trip', null],
  ])('of %s in the trip %s is %s', (dayId, slug, date) => {
    expect(pinDate(dayId, slug)).toBe(date)
  })
})
