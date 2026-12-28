import { describe, expect, it } from 'vitest'
import { findNextBooking } from '@/domains/today/next-booking'
import { instantAt } from '@/shared/clock'
import { sampleTrip } from '@test/helpers/sample-trip'

const LISBON = 'Europe/Lisbon'
const trip = sampleTrip()
const at = (date: string, time: string, zone = LISBON) =>
  findNextBooking(trip, instantAt(date, time, zone), zone)
const only = (change: object, now: string) =>
  findNextBooking(
    { ...trip, bookings: [{ ...trip.bookings[0], ...change }] as never },
    instantAt('2027-05-12', now, LISBON),
    LISBON,
  )

describe('the next booking', () => {
  it('is the flight before the trip, with the time on the ticket', () => {
    expect(at('2027-05-01', '09:00')).toEqual({
      id: 'sample-flight-out',
      name: 'Flight to Lisbon',
      when: 'Sun 9 May, 23:50',
    })
  })

  it('is the hotel until its check-in, and then the next one', () => {
    expect(at('2027-05-10', '14:59')?.when).toBe('Mon 10 May, 15:00')
    expect(at('2027-05-10', '15:00')?.id).not.toBe('sample-hotel-lisbon')
  })

  it('uses the time of the place and not of the phone', () => {
    // 15:30 in Singapore is 08:30 in Lisbon, so the check-in is still ahead.
    expect(at('2027-05-10', '15:30', 'Asia/Singapore')?.id).toBe(
      'sample-hotel-lisbon',
    )
  })

  it('does not exist after the last booking', () => {
    expect(at('2027-06-01', '09:00')).toBeUndefined()
  })

  it('leaves out a cancelled booking and one without a date', () => {
    const tomorrow = { date_start: '2027-05-13', details: {} }
    expect(only(tomorrow, '09:00')?.when).toBe('Thu 13 May')
    expect(only({ ...tomorrow, status: 'cancelled' }, '09:00')).toBeUndefined()
    expect(only({ date_start: undefined, details: {} }, '09:00')).toBe(
      undefined,
    )
    expect(only({ date_start: '2027-02-xx', details: null }, '09:00')).toBe(
      undefined,
    )
  })

  it('keeps a booking without a time until its day is over', () => {
    const today = { date_start: '2027-05-12', details: {} }
    expect(only(today, '23:59')?.when).toBe('Wed 12 May')
    expect(only({ ...today, date_start: '2027-05-11' }, '00:00')).toBe(
      undefined,
    )
  })
})
