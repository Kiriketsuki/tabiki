import { describe, expect, it } from 'vitest'
import type { BookingDetails } from '@/domains/booking/models/booking-types'
import {
  momentsOf,
  withEmptyMomentsFilled,
  withMoment,
} from '@/domains/booking/services/booking-moments'

type Booking = Parameters<typeof momentsOf>[0]
const booking = (
  type: Booking['type'],
  dates: Partial<Booking>,
  details: object,
): Booking => ({ type, ...dates, details: details as BookingDetails })
const saved = withEmptyMomentsFilled

describe('The two moments of a booking', () => {
  it.each<[string, Booking, string, string]>([
    [
      'the times of the flight, as the ticket does',
      booking(
        'flight',
        { date_start: '2027-05-10', date_end: '2027-05-10' },
        {
          departure_time: '2027-05-09T23:50',
          arrival_time: '2027-05-10T09:10',
        },
      ),
      '2027-05-09T23:50',
      '2027-05-10T09:10',
    ],
    [
      'the dates of a flight without times',
      booking(
        'flight',
        { date_start: '2027-05-10' },
        { departure_time: '', arrival_time: '' },
      ),
      '2027-05-10',
      '',
    ],
    [
      'the time of the hotel at the date',
      booking(
        'hotel',
        { date_start: '2027-05-10', date_end: '2027-05-14T10:00' },
        { check_in_time: '15:00' },
      ),
      '2027-05-10T15:00',
      '2027-05-14T10:00',
    ],
    [
      'the time of a hotel without a date',
      booking('hotel', {}, { check_in_time: '9:00' }),
      '09:00',
      '',
    ],
    [
      'the table of a restaurant',
      booking(
        'restaurant',
        { date_start: '2027-05-11' },
        { reservation_time: '2027-05-11T19:30' },
      ),
      '2027-05-11T19:30',
      '',
    ],
    [
      'the dates of any other kind',
      booking(
        'activity',
        { date_start: '2027-05-11T10:00' },
        { time_slot: '10:00 to 11:00' },
      ),
      '2027-05-11T10:00',
      '',
    ],
  ])('are %s', (_name, one, start, end) => {
    expect(momentsOf(one)).toEqual({ start, end })
    // A save changes nothing that a person sees, also the second time.
    expect(momentsOf(saved(one))).toEqual({ start, end })
    expect(saved(saved(one))).toEqual(saved(one))
  })

  it('go to both places after a change', () => {
    const moment = '2027-05-09T23:50'
    const flight = booking('flight', {}, { seat: '14A' })
    expect(withMoment(flight, 'start', moment)).toEqual({
      type: 'flight',
      date_start: moment,
      details: { seat: '14A', departure_time: moment },
    })
    const hotel = booking('hotel', {}, { check_out_time: '11:00' })
    expect(withMoment(hotel, 'start', moment)).toMatchObject({
      date_start: moment,
      details: { check_in_time: '23:50', check_out_time: '11:00' },
    })
    expect(withMoment(hotel, 'end', '2027-05-12')).toMatchObject({
      date_end: '2027-05-12',
      details: { check_out_time: undefined },
    })
  })

  it('stay apart when nobody changes them, and fill an empty place', () => {
    const times = { departure_time: '2027-05-09T23:50', arrival_time: '' }
    const two = booking('flight', { date_start: '2027-05-10' }, times)
    expect(saved(two)).toEqual(two)
    const one = booking('flight', { date_end: '2027-05-10T09:10' }, times)
    expect(saved(one)).toMatchObject({
      date_start: '2027-05-09T23:50',
      details: { arrival_time: '2027-05-10T09:10' },
    })
  })

  it('keep a text that is no time', () => {
    const hotel = booking('hotel', {}, { check_in_time: 'from 3 pm' })
    expect(withMoment(hotel, 'start', '2027-05-10T15:00')).toMatchObject({
      date_start: '2027-05-10T15:00',
      details: { check_in_time: 'from 3 pm' },
    })
    const flight = booking('flight', {}, { departure_time: 'late' })
    expect(saved(flight).date_start).toBeUndefined()
    expect(momentsOf(flight).start).toBe('late')
  })
})
