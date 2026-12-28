// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { BookingService } from '@/domains/booking/services/BookingService'
import { bookingForStop } from '@/domains/booking/services/booking-for-stop'
import { realStop } from '@/domains/today/real-stop'
import { PlanSnapshotRepository } from '@/domains/today/repositories/PlanSnapshotRepository'
import { TestPlanService } from '@/domains/today/services/TestPlanService'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { sampleDevice } from '@test/helpers/backup-device'

const TRIP = 'portugal-sample'
const STOP = 'arrive-lisbon'
const OTHER = 'metro-to-hotel'
const REAL = '2027-05-10T09:10'

async function testDay() {
  const { db, sql } = await sampleDevice()
  const plan = new TestPlanService(new PlanSnapshotRepository(db))
  const trips = new TripRepository(db)
  const bookings = new BookingService(db)
  const read = async (id: string) =>
    (await trips.findWithEverything(TRIP))!.bookings!.find(
      (each) => each.id === id,
    )!
  const move = (time: string, stop = STOP) =>
    sql.prepare('UPDATE items SET time_start = ? WHERE id = ?').run(time, stop)
  /** Books a stop the way the booking page does it from Today. */
  const book = async (stopId = STOP) => {
    const trip = (await trips.findWithEverything(TRIP))!
    const shown = trip.items.find(({ id }) => id === stopId)!
    const stop = await realStop(db, TRIP, shown)
    const day = trip.days.find(({ id }) => id === stop.day_id)
    const input = bookingForStop(TRIP, stop, day)
    return (await bookings.createBooking(input, [stopId])).id
  }
  const start = () => plan.start(TRIP, 'Portugal Sample', '2027-05-10')
  const putBack = () => plan.putBack(TRIP)
  return { db, sql, plan, bookings, read, move, book, start, putBack }
}

const flight = {
  trip_id: TRIP,
  type: 'flight' as const,
  status: 'confirmed' as const,
  name: 'Made-up flight',
  date_start: '2027-05-10T23:11',
  details: {
    airline: 'Example Air',
    flight_number: 'EX1',
    departure_time: '2027-05-10T23:11',
    arrival_time: '',
  },
}

describe('a booking made during a test day', () => {
  it('takes the real time of the stop, not the pretended one', async () => {
    const day = await testDay()
    await day.start()
    day.move('23:11')

    const id = await day.book()
    await day.putBack()

    expect((await day.read(id)).date_start).toBe(REAL)
    expect(JSON.stringify(await day.read(id))).not.toContain('23:11')
  })

  it('takes the new name of a stop that the person renamed', async () => {
    const day = await testDay()
    await day.start()
    day.move('23:11')
    day.sql
      .prepare('UPDATE items SET name = ? WHERE id = ?')
      .run('Made-up new name', STOP)

    const id = await day.book()

    const booking = await day.read(id)
    expect(booking.name).toBe('Made-up new name')
    expect(booking.date_start).toBe(REAL)
  })

  it('keeps the time that a stop added during the test has', async () => {
    const day = await testDay()
    await day.start()
    day.sql
      .prepare(
        `INSERT INTO items (id, day_id, type, name, time_start, sort_order)
         SELECT 'added', day_id, 'meal', 'Made-up table', '20:00', 99
         FROM items WHERE id = ?`,
      )
      .run(STOP)

    const id = await day.book('added')
    await day.putBack()

    const booking = await day.read(id)
    expect(booking.date_start).toBe('2027-05-10T20:00')
    expect(booking.details).toMatchObject({
      reservation_time: '2027-05-10T20:00',
    })
  })

  it('keeps the real time when the stop moves again or goes away', async () => {
    const day = await testDay()
    await day.start()
    day.move('23:11')
    const id = await day.book()

    day.move('23:30')
    await day.putBack()
    expect((await day.read(id)).date_start).toBe(REAL)

    await day.start()
    day.sql.prepare('DELETE FROM items WHERE id = ?').run(STOP)
    await day.putBack()
    expect((await day.read(id)).date_start).toBe(REAL)
  })

  it('keeps the real time when the test ends without a change', async () => {
    const day = await testDay()
    await day.start()
    day.move('23:11')
    const id = await day.book()
    day.move('09:10')

    expect(await day.plan.waiting()).toEqual([])
    expect((await day.read(id)).date_start).toBe(REAL)
  })
})

describe('Put back writes no booking', () => {
  it('leaves a booking that got its stop during the test', async () => {
    const day = await testDay()
    const { id } = await day.bookings.createBooking(flight)
    await day.start()
    day.move('23:11')
    await day.bookings.replaceLinkedItems(id, [STOP])
    const before = await day.read(id)

    await day.putBack()

    expect(await day.read(id)).toEqual(before)
  })

  it('leaves a booking with two stops', async () => {
    const day = await testDay()
    const { id } = await day.bookings.createBooking(
      { ...flight, date_start: REAL },
      [STOP, OTHER],
    )
    await day.start()
    day.move('09:10', OTHER)

    await day.putBack()

    expect((await day.read(id)).date_start).toBe(REAL)
  })

  it('leaves a change that another window saves at the same moment', async () => {
    const day = await testDay()
    await day.start()
    day.move('23:11')
    const id = await day.book()
    const write = day.db.executeBatch.bind(day.db)
    day.db.executeBatch = async (statements, check) => {
      day.db.executeBatch = write
      await day.bookings.updateBooking({
        ...(await day.read(id)),
        date_start: '2027-05-10T07:45',
      })
      await write(statements, check)
    }

    await day.putBack()

    expect((await day.read(id)).date_start).toBe('2027-05-10T07:45')
  })
})
