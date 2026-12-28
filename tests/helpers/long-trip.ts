import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import { sampleTrip } from './sample-trip'

const DAYS = 14
const STOPS = 200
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
  const perDay = Math.ceil(STOPS / DAYS)
  const items = Array.from({ length: STOPS }, (_, index) => {
    const place = index % perDay
    const start = 7 * 60 + place * 65
    const name = PLACES[(index * 3) % PLACES.length]
    return {
      ...firstStop,
      id: `long-stop-${index + 1}`,
      day_id: days[Math.floor(index / perDay)].id,
      type: TYPES[index % TYPES.length],
      name,
      sort_order: place,
      time_start: clock(start),
      time_end: index % 4 === 0 ? undefined : clock(start + 50),
      duration: 50,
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
  return {
    ...sample,
    trip: {
      ...sample.trip,
      name: 'Grand Tour of the Lighthouses and the Paper Lantern Coast',
      end_date: dateOf(DAYS - 1),
    },
    days,
    items,
    bookings: sample.bookings.map((booking) => ({
      ...booking,
      name: `${booking.name} with the Made-up Coast and Harbour Company`,
    })),
    booking_links: sample.booking_links.map((link, index) => ({
      ...link,
      item_id: items[index].id,
    })),
    pins: [],
  }
}
