import type { PersistedBooking } from '@/domains/booking/models/persisted'
import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import { instantAt } from '@/shared/clock'
import { dayText } from '@/shared/date-words'
import { resolveZones, type TripZones } from './time-zones'
import type { TodayTrip } from './timeline'

export interface NextBooking {
  readonly id: string
  readonly name: string
  /** The day and the time, such as "Sun 9 May, 23:50". */
  readonly when: string
}

const START = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/
const TIME = /^\d{2}:\d{2}/

/** The field of each type that holds the time on the ticket. */
const MOMENT_FIELDS = ['departure_time', 'reservation_time']
const TIME_FIELDS = ['check_in_time', 'time_slot']

/** The first booking that has not started at `now`. A cancelled one never counts. */
export function findNextBooking(
  trip: TodayTrip,
  now: Date,
  phoneZone: string,
): NextBooking | undefined {
  const zones = resolveZones(trip, phoneZone)
  const [next] = (trip.bookings ?? [])
    .filter(({ status }) => status !== 'cancelled')
    .flatMap((booking) => {
      const start = startOf(booking)
      if (!start) return []
      const zone = zoneOf(trip, zones, booking.id, start.date, phoneZone)
      // Without a time, a booking can still be ahead until its day is over.
      const moment = start.time
        ? instantAt(start.date, start.time, zone)
        : instantAt(addDaysISO(start.date, 1), '00:00', zone)
      return moment > now ? [{ booking, start, moment }] : []
    })
    .sort((a, b) => a.moment.getTime() - b.moment.getTime())
  if (!next) return undefined

  const { booking, start } = next
  return {
    id: booking.id,
    name: booking.name,
    when: [dayText(start.date), start.time].filter(Boolean).join(', '),
  }
}

function startOf(
  booking: PersistedBooking,
): { readonly date: string; readonly time?: string } | undefined {
  // An old or imported booking can hold no details at all.
  const details = (booking.details ?? {}) as unknown as Record<string, unknown>
  const texts = (keys: readonly string[]) =>
    keys.map((key) => details[key]).filter((value) => typeof value === 'string')
  const [match] = [...texts(MOMENT_FIELDS), booking.date_start ?? '']
    .map((value) => START.exec(value))
    .filter((found) => found !== null)
  if (!match || Number.isNaN(Date.parse(`${match[1]}T00:00:00Z`))) {
    return undefined
  }
  const [, date, time] = match
  const other = texts(TIME_FIELDS).map((value) => TIME.exec(value)?.[0])
  return { date, time: time ?? other.find(Boolean) }
}

/** The place of the booking decides. Before the trip, the phone is at home. */
function zoneOf(
  trip: TodayTrip,
  zones: TripZones,
  bookingId: string,
  date: string,
  phoneZone: string,
): string {
  const day = trip.days.find((candidate) => candidate.date === date)
  const stop = trip.items.find(
    (item) =>
      item.day_id === day?.id &&
      trip.booking_links?.some(
        (link) => link.booking_id === bookingId && link.item_id === item.id,
      ),
  )
  return (
    (stop && zones.stops.get(stop.id)) ??
    (day && zones.days.get(day.id)?.start) ??
    phoneZone
  )
}
