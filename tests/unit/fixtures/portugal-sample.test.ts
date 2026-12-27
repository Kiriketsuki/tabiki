import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseFolder } from '@/lib/trkip-format'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { sampleDevice } from '@test/helpers/backup-device'

const SAMPLE_DIR = 'tests/fixtures/portugal-sample'
const TRIP_FILE = /\.trkip$/

function readSample(): Map<string, string> {
  return new Map(
    readdirSync(SAMPLE_DIR)
      .filter((name) => TRIP_FILE.test(name))
      .map((name) => [name, readFileSync(join(SAMPLE_DIR, name), 'utf8')]),
  )
}

describe('Portugal sample trip', () => {
  const { data, validation } = parseFolder(readSample())

  it('parses with no errors and no warnings', () => {
    expect(validation.errors).toEqual([])
    expect(validation.warnings).toEqual([])
  })

  it('holds seven days and three bookings', () => {
    expect(data?.days).toHaveLength(7)
    expect(data?.trip.bookings).toHaveLength(3)
  })

  it('links every booking to stops that exist', () => {
    const stopIds = data?.days.flatMap((day) =>
      day.items.map((item) => item.id),
    )
    for (const booking of data?.trip.bookings ?? []) {
      expect(booking.item_ids?.length, booking.id).toBeGreaterThan(0)
      expect(stopIds).toEqual(expect.arrayContaining([...booking.item_ids!]))
    }
  })

  it('gives the check-in in Porto a code and an address after the import', async () => {
    const { db } = await sampleDevice()
    const trip = await new TripRepository(db).findWithEverything(
      'portugal-sample',
    )
    const checkIn = trip?.items.find((item) => item.id === 'checkin-porto')
    const link = trip?.booking_links?.find(
      ({ item_id }) => item_id === 'checkin-porto',
    )
    const booking = trip?.bookings?.find(({ id }) => id === link?.booking_id)

    expect(booking?.confirmation_code).toBe('EXAMPLE3')
    expect(checkIn?.location?.address).toBe('Rua do Exemplo 12, Porto')
    expect(booking?.details).toMatchObject({
      address: 'Rua do Exemplo 12, Porto',
    })
  })
})
