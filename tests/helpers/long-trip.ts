import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import { sampleTrip } from './sample-trip'

const DAYS = 14
const STOPS = 200
const BOOKINGS = 60
/** Day 2 is a full day. The other days share the rest. */
const FULL_DAY_STOPS = 25
/** Made-up names. Some hold a word that fits no narrow line. */
const PLACES = [
  'Museum of the Made-up Lighthouse Keepers and Their Seventeen Cats',
  'Donaudampfschifffahrtsgesellschaftskapitänsmützenausstellung',
  'Lunch',
  'Old Observatory on the Hill with the Very Long Staircase',
  'พิพิธภัณฑ์นาฬิกาที่แต่งขึ้นมาริมแม่น้ำ',
  'Covered Market of Paper Lanterns, North Entrance',
  'حديقة الفوانيس الورقية القديمة',
  'Ferry to the Far Side of the Bay and Back Before Sunset',
] as const
const TYPES = ['activity', 'meal', 'transport', 'shopping', 'rest'] as const

const two = (value: number) => String(value).padStart(2, '0')
const clock = (minutes: number) =>
  `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`
const dateOf = (index: number) => `2027-05-${two(10 + index)}`

/** A trip with 14 days, 200 stops and long names. Everything in it is made up. */
export function longTrip(): MappedEntities {
  const sample = sampleTrip()
  const [firstDay] = sample.days
  const [firstStop] = sample.items
  const days = Array.from({ length: DAYS }, (_, index) => ({
    ...firstDay,
    id: `long-day-${index + 1}`,
    day_number: index + 1,
    date: dateOf(index),
    title:
      index % 3 === 0
        ? 'From the Harbour of Paper Boats to the Upper Town and Home Again'
        : `Day of ${PLACES[index % PLACES.length]}`,
    body: index % 4 === 3 ? 'Bring the blue folder.\n\nAsk for the key.' : '',
  }))
  const rest = STOPS - FULL_DAY_STOPS
  const places = days.flatMap(({ id }, index) => {
    const other = index > 1 ? index - 1 : index
    const isOneMore = other < rest % (DAYS - 1)
    const count =
      index === 1
        ? FULL_DAY_STOPS
        : Math.floor(rest / (DAYS - 1)) + (isOneMore ? 1 : 0)
    const gap = Math.floor((16 * 60) / count)
    return Array.from({ length: count }, (_, place) => ({
      dayId: id,
      place,
      gap,
    }))
  })
  const items = places.map(({ dayId, place, gap }, index) => {
    const start = 7 * 60 + place * gap
    const name = PLACES[(index * 3) % PLACES.length]
    return {
      ...firstStop,
      id: `long-stop-${index + 1}`,
      day_id: dayId,
      type: TYPES[index % TYPES.length],
      name,
      sort_order: place,
      time_start: clock(start),
      time_end: index % 4 === 0 ? undefined : clock(start + gap - 5),
      duration: gap - 5,
      booked: index % 5 === 0,
      location: {
        name: `Corner of ${PLACES[(index + 1) % PLACES.length]}`,
        lat: 38.7 + ((index * 7) % 40) / 1000,
        lng: -9.2 + ((index * 11) % 60) / 1000,
      },
      cost: { amount: 1234.5, currency: 'EUR' },
      notes: undefined,
    }
  })
  const bookings = Array.from({ length: BOOKINGS }, (_, index) => {
    const booking = sample.bookings[index % sample.bookings.length]
    const day = Math.floor((index * DAYS) / BOOKINGS)
    return {
      ...booking,
      id: `long-booking-${index + 1}`,
      name: `${booking.name} with the Made-up Coast and Harbour Company`,
      confirmation_code: `EXAMPLE${index + 1}`,
      date_start: dateOf(day),
      date_end: dateOf(Math.min(day + 1, DAYS - 1)),
    }
  })
  return {
    ...sample,
    trip: {
      ...sample.trip,
      name: 'Grand Tour of the Lighthouses and the Paper Lantern Coast',
      end_date: dateOf(DAYS - 1),
    },
    days,
    items,
    bookings,
    booking_links: bookings.map(({ id }, index) => ({
      ...sample.booking_links[0],
      booking_id: id,
      item_id: items[index * 3].id,
    })),
    pins: [],
  }
}
