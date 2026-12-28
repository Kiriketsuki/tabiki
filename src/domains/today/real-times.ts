import type {
  PersistedBooking,
  PersistedBookingItemLink,
} from '@/domains/booking/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { SavedStops } from './repositories/PlanSnapshotRepository'

/** The details of a booking that take their time from a stop. */
const TIMES_IN_DETAILS = ['departure_time', 'reservation_time']

/** The day of a stop with its time, as a new booking takes it. */
const momentOf = (date: string, stop: PersistedItem | undefined) =>
  stop?.time_start ? `${date}T${stop.time_start}` : date

interface TestDay {
  readonly before: SavedStops
  readonly bookings: readonly PersistedBooking[]
  readonly links: readonly PersistedBookingItemLink[]
  readonly stops: readonly PersistedItem[]
  readonly dates: ReadonlyMap<string, string>
}

/**
 * The bookings that took a pretended time from a stop, with the real time. Only
 * a booking that got its stop during the test can hold one. A time that differs
 * from the stop on the screen is a time that the person typed, and it stays.
 */
export function withRealTimes({
  before,
  bookings,
  links,
  stops,
  dates,
}: TestDay): readonly PersistedBooking[] {
  const linkedBefore = new Set(before.links.map((link) => link.booking_id))
  return bookings.flatMap((booking) => {
    if (linkedBefore.has(booking.id)) return []
    const details = booking.details as unknown as Record<string, unknown>
    for (const { booking_id, item_id } of links) {
      if (booking_id !== booking.id) continue
      const shown = stops.find(({ id }) => id === item_id)
      const date = shown && dates.get(shown.day_id)
      if (!shown || !date) continue
      const saved = before.stops.find(({ id }) => id === item_id)
      const pretended = momentOf(date, shown)
      const real = momentOf((saved && dates.get(saved.day_id)) ?? date, saved)
      if (pretended === real || booking.date_start !== pretended) continue
      const times = TIMES_IN_DETAILS.filter((key) => details[key] === pretended)
      return [
        {
          ...booking,
          date_start: real,
          details: {
            ...details,
            ...Object.fromEntries(
              times.map((key) => [key, saved?.time_start ? real : '']),
            ),
          } as unknown as PersistedBooking['details'],
        },
      ]
    }
    return []
  })
}
