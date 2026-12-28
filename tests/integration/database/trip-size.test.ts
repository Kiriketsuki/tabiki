// @vitest-environment node
import { expect, it } from 'vitest'
import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { exportToZip } from '@/domains/trip-data/adapters/zip-adapter'
import { readTripZip } from '@/domains/trip-data/adapters/read-trip-files'
import { ExportService } from '@/domains/trip-data/services/export-service'
import { serializeFolder } from '@/lib/trkip-format'
import { device } from '@test/helpers/backup-device'
import {
  importService,
  readSampleFolder,
  TRIP,
} from '@test/helpers/full-sample-trip'

it('imports an export of 90 days with 15 stops each', async () => {
  const { trip, days: sample } = readSampleFolder()
  const days = Array.from({ length: 90 }, (_, day) => ({
    ...sample[0],
    date: addDaysISO(trip.start_date, day),
    day_number: day + 1,
    items: Array.from({ length: 15 }, (_, stop) => ({
      id: `walk-${day}-${stop}`,
      type: 'activity' as const,
      name: `Lisbon walk ${day + 1}.${stop + 1}`,
    })),
  }))
  const files = serializeFolder({
    trip: { ...trip, end_date: days[89].date, bookings: [] },
    days,
  })
  const source = await device()
  const target = await device()
  try {
    const saved = await importService(source.db).importTrip(files)
    expect(saved.status).toBe('success')
    const trips = new TripRepository(source.db)
    const service = new ExportService((slug) => trips.findWithEverything(slug))
    const zip = exportToZip(await service.exportTrip(TRIP))
    const opened = readTripZip(new Uint8Array(await zip.arrayBuffer()))
    const result = await importService(target.db).importTrip(opened)
    expect(result.status).toBe('success')
    const rows = target.records()
    expect(rows.days).toHaveLength(90)
    expect(rows.items.map(({ name }) => name).sort()).toEqual(
      days.flatMap((day) => day.items.map((stop) => stop.name)).sort(),
    )
  } finally {
    source.sql.close()
    target.sql.close()
  }
}, 30_000)

it('leaves no part of a trip behind after a mistake in the year', async () => {
  const { trip } = readSampleFolder()
  const target = await device()
  try {
    const before = target.records()
    const files = serializeFolder({
      trip: { ...trip, end_date: '2030-05-16' },
      days: [],
    })
    const result = await importService(target.db).importTrip(files)
    expect(result).toMatchObject({
      status: 'error',
      errors: [{ code: 'TRIP_TOO_LONG' }],
    })
    expect(target.records()).toEqual(before)
  } finally {
    target.sql.close()
  }
})
