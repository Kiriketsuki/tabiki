// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { scaffoldDays } from '@/domains/itinerary/services/scaffoldDays'
import { PinRepository } from '@/domains/map/repositories/PinRepository'
import { DayRepository } from '@/domains/trip/repositories/DayRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { ExportService } from '@/domains/trip-data/services/export-service'
import {
  applyMergePlan,
  computeMergePlan,
} from '@/domains/trip-data/services/merge-service'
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
