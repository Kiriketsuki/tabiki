import { expect, it } from 'vitest'
import { bookingForStop } from '@/domains/booking/services/booking-for-stop'
import { sampleTrip } from '@test/helpers/sample-trip'

const { days, items } = sampleTrip()
const stop = {
  ...items.find((item) => item.name === 'Pena Palace')!,
  time_start: '10:00',
}
const day = days.find(({ id }) => id === stop.day_id)

it.each([
  [{ type: 'activity' }, 'activity', { venue: 'Pena Palace' }],
  [{ type: 'stay' }, 'hotel', { property_name: 'Pena Palace' }],
  [
    { type: 'meal' },
    'restaurant',
    {
      restaurant_name: 'Pena Palace',
      reservation_time: '2027-05-12T10:00',
      party_size: 1,
    },
  ],
  [
    { type: 'transport', category: 'flight' },
    'flight',
    expect.objectContaining({ departure_time: '2027-05-12T10:00' }),
  ],
  [{ type: 'transport' }, 'generic', { custom_fields: {} }],
] as const)('makes the booking for %o', (change, type, details) => {
  const booked = bookingForStop(
    'trip',
    { ...stop, category: undefined, ...change },
    day,
  )

  expect(booked).toEqual({
    trip_id: 'trip',
    type,
    status: 'confirmed',
    name: 'Pena Palace',
    date_start: '2027-05-12T10:00',
    details,
  })
})

it('keeps only the date of a stop without a time', () => {
  const booked = bookingForStop('trip', { ...stop, time_start: undefined }, day)
  expect(booked.date_start).toBe('2027-05-12')
})
