// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { BookingService } from '@/domains/booking/services/BookingService'
import { bookingForStop } from '@/domains/booking/services/booking-for-stop'
import { PlanSnapshotRepository } from '@/domains/today/repositories/PlanSnapshotRepository'
import { TestPlanService } from '@/domains/today/services/TestPlanService'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { sampleDevice } from '@test/helpers/backup-device'

const TRIP = 'portugal-sample'
const STOP = 'arrive-lisbon'
const DATE = '2027-05-10'

async function testDayBooking(changed: string) {
  const { db, sql } = await sampleDevice()
  const testDay = new TestPlanService(new PlanSnapshotRepository(db))
  const trips = new TripRepository(db)

  await testDay.start(TRIP, 'Portugal Sample', DATE)
  sql.prepare(`UPDATE items SET time_start = ? WHERE id = ?`).run(changed, STOP)
  const trip = (await trips.findWithEverything(TRIP))!
  const stop = trip.items.find(({ id }) => id === STOP)!
  const day = trip.days.find(({ id }) => id === stop.day_id)
  const { id } = await new BookingService(db).createBooking(
    bookingForStop(TRIP, stop, day),
    [STOP],
  )
  const read = async () =>
    (await trips.findWithEverything(TRIP))!.bookings!.find(
      (each) => each.id === id,
    )!
  return { testDay, sql, db, id, read, stop }
}

describe('a booking made during a test day', () => {
  it('does not keep the pretended time after the plan is put back', async () => {
    const { testDay, read } = await testDayBooking('23:11')

    await testDay.putBack(TRIP)

    expect(JSON.stringify(await read())).not.toContain('23:11')
  })

  it('takes the real time of the stop, and keeps its code', async () => {
    const { testDay, read, db, id, sql } = await testDayBooking('23:11')
    const real = JSON.parse(
      sql
        .prepare(`SELECT stops_before FROM plan_snapshots WHERE trip_id = ?`)
        .get(TRIP)!['stops_before'] as string,
    ).stops.find((each: { id: string }) => each.id === STOP).time_start
    const bookings = new BookingService(db)
    await bookings.updateBooking({
      ...(await read()),
      id,
      confirmation_code: 'MADEUP9',
    })

    await testDay.putBack(TRIP)

    const booking = await read()
    expect(booking.date_start).toBe(`${DATE}T${real}`)
    expect(booking.confirmation_code).toBe('MADEUP9')
  })

  it('keeps a time that the person typed', async () => {
    const { testDay, read, db } = await testDayBooking('23:11')
    await new BookingService(db).updateBooking({
      ...(await read()),
      date_start: `${DATE}T07:45`,
    })

    await testDay.putBack(TRIP)

    expect((await read()).date_start).toBe(`${DATE}T07:45`)
  })
})
