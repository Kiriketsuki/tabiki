import type { FlightDetails } from '@/domains/booking/models/booking-types'
import type {
  PersistedBooking,
  PersistedBookingAttachment,
} from '@/domains/booking/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { isPdf } from '@/domains/booking/services/AttachmentService'
import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import type { FullTrip, PersistedDay } from '@/domains/trip/models/persisted'
import { instantAt } from '@/shared/clock'
import { flightBooking, flightOf, localDateTime } from './flight-of-stop'
import type { StopFlight } from './flight-of-stop'
import { compareStops, resolveZones } from './time-zones'
import type { TripZones } from './time-zones'

export type TodayTrip = Pick<
  FullTrip,
  | 'days'
  | 'items'
  | 'destinations'
  | 'bookings'
  | 'booking_links'
  | 'booking_attachments'
> & { readonly trip: Pick<FullTrip['trip'], 'start_date' | 'end_date'> }

export interface TodayStop {
  readonly id: string
  readonly name: string
  /** The date in the plan. A stop past midnight keeps the date of its start. */
  readonly date: string
  readonly zone: string
  /** Missing for a flight that only a booking holds. */
  readonly item?: PersistedItem
  /** The linked bookings that nobody cancelled. */
  readonly bookings: readonly PersistedBooking[]
  /** The first booking holds a ticket or another file. */
  readonly hasFile?: boolean
  /** The files of the first booking that Tabiki can show. */
  readonly tickets?: readonly PersistedBookingAttachment[]
  /** The flight that a linked booking holds. */
  readonly flight?: StopFlight
  /** Both are missing for a stop without a start time. */
  readonly start?: Date
  readonly end?: Date
  /** The zone where the stop ends. A flight can land in another zone. */
  readonly endZone?: string
}

export interface TimedStop extends TodayStop {
  readonly start: Date
  readonly end: Date
}

export function isTimed(stop: TodayStop): stop is TimedStop {
  return stop.start !== undefined && stop.end !== undefined
}

const MS_PER_MINUTE = 60_000

/** All stops of the trip in order, without the skipped ones. */
export function buildTimeline(
  trip: TodayTrip,
  phoneZone: string,
): readonly TodayStop[] {
  return buildStops(trip, phoneZone).planned
}

/** The skipped stops in order. The list still shows them, with a line through. */
export function skippedStops(
  trip: TodayTrip,
  phoneZone: string,
): readonly TodayStop[] {
  return buildStops(trip, phoneZone).skipped
}

function buildStops(
  trip: TodayTrip,
  phoneZone: string,
): {
  readonly planned: readonly TodayStop[]
  readonly skipped: readonly TodayStop[]
} {
  const zones = resolveZones(trip, phoneZone)
  const days = [...trip.days].sort((a, b) => a.date.localeCompare(b.date))
  const plan = days.map((day) => {
    const all = trip.items
      .filter((item) => item.day_id === day.id)
      .map((item) => ({ item, start: startMs(item, day.date, zones) }))
      .sort((a, b) => a.start - b.start || compareStops(a.item, b.item))
      .map(({ item }) => item)
    return {
      day,
      items: all.filter((item) => item.skipped !== true),
      skipped: all.filter((item) => item.skipped === true),
    }
  })
  const route = plan.flatMap(({ items }) => items)
  const firstZone = days.length > 0 ? zones.days.get(days[0].id) : undefined

  return {
    planned: [
      ...flightsBeforeTrip(trip, phoneZone, firstZone?.start ?? phoneZone),
      ...plan.flatMap(({ day, items }) =>
        items.map((item) =>
          toStop(trip, zones, day, items, item, route, phoneZone),
        ),
      ),
    ],
    skipped: plan.flatMap(({ day, items, skipped }) =>
      skipped.map((item) =>
        toStop(trip, zones, day, items, item, route, phoneZone),
      ),
    ),
  }
}

/** The real moment decides, because two zones can share one day. */
function startMs(item: PersistedItem, date: string, zones: TripZones): number {
  const zone = zones.stops.get(item.id)
  return item.time_start && zone
    ? instantAt(date, item.time_start, zone).getTime()
    : Number.MAX_SAFE_INTEGER
}

function toStop(
  trip: TodayTrip,
  zones: TripZones,
  day: PersistedDay,
  dayItems: readonly PersistedItem[],
  item: PersistedItem,
  route: readonly PersistedItem[],
  phoneZone: string,
): TodayStop {
  const zoneOf = (id: string): string => zones.stops.get(id) ?? 'UTC'
  const zone = zoneOf(item.id)
  const bookings = bookingsOf(trip, item.id)
  const place = route.indexOf(item)
  const start = item.time_start
    ? instantAt(day.date, item.time_start, zone)
    : undefined
  const flight = flightBooking(bookings)
  const before = place > 0 ? route[place - 1] : undefined
  const stop = {
    id: item.id,
    name: item.name,
    date: day.date,
    zone,
    item,
    bookings,
    hasFile: hasFile(trip, bookings.at(0)),
    tickets: ticketsOf(trip, bookings.at(0)),
    flight: flightOf(bookings, {
      startsAt: item.time_start && `${day.date}T${item.time_start}`,
      start,
      zone,
      zoneBefore: before ? zoneOf(before.id) : phoneZone,
      hasStopAfter:
        flight !== undefined &&
        place >= 0 &&
        route
          .slice(place + 1)
          .some((other) => isLinked(trip, flight.id, other.id)),
    }),
  }
  if (!start) return stop

  const after = place < 0 ? undefined : route.at(place + 1)
  const flies = isFlight(item, bookings) && after !== undefined
  const endZone = flies ? zoneOf(after.id) : zone
  const nextStart = dayItems
    .filter((other) => other.time_start)
    .map((other) =>
      instantAt(day.date, other.time_start ?? '', zoneOf(other.id)),
    )
    .find((other) => other > start)

  return {
    ...stop,
    start,
    endZone,
    end:
      plannedEnd(item, day.date, start, endZone) ??
      nextStart ??
      midnightAfter(day.date, zone),
  }
}

function plannedEnd(
  item: PersistedItem,
  date: string,
  start: Date,
  endZone: string,
): Date | undefined {
  if (item.time_end) return firstMoment(date, item.time_end, endZone, start)
  if (item.duration) {
    return new Date(start.getTime() + item.duration * MS_PER_MINUTE)
  }
  return undefined
}

/**
 * The first moment from `start` on when a clock in `zone` shows `time`. A
 * flight over the date line can land up to one date earlier or two dates later.
 */
function firstMoment(
  date: string,
  time: string,
  zone: string,
  start: Date,
): Date | undefined {
  return [-1, 0, 1, 2]
    .map((days) => instantAt(addDaysISO(date, days), time, zone))
    .find((moment) => moment >= start)
}

function midnightAfter(date: string, zone: string): Date {
  return instantAt(addDaysISO(date, 1), '00:00', zone)
}

function hasFile(trip: TodayTrip, booking?: PersistedBooking): boolean {
  return (trip.booking_attachments ?? []).some(
    (file) => file.booking_id === booking?.id,
  )
}

/** A document comes before a photo, because a ticket is seldom a photo. */
function ticketsOf(
  trip: TodayTrip,
  booking?: PersistedBooking,
): readonly PersistedBookingAttachment[] {
  const files = (trip.booking_attachments ?? []).filter(
    (file) => file.booking_id === booking?.id && canShow(file),
  )
  const isDocument = ({ kind }: PersistedBookingAttachment) =>
    kind === 'document'
  return [
    ...files.filter(isDocument),
    ...files.filter((file) => !isDocument(file)),
  ]
}

const canShow = (file: PersistedBookingAttachment): boolean =>
  isPdf(file) || file.mime_type.startsWith('image/')

const isLinked = (trip: TodayTrip, bookingId: string, itemId: string) =>
  (trip.booking_links ?? []).some(
    (link) => link.booking_id === bookingId && link.item_id === itemId,
  )

/** The linked bookings that nobody cancelled. */
export function bookingsOf(
  trip: TodayTrip,
  itemId: string,
): readonly PersistedBooking[] {
  return (trip.booking_links ?? [])
    .filter((link) => link.item_id === itemId)
    .flatMap(
      (link) =>
        trip.bookings?.find((booking) => booking.id === link.booking_id) ?? [],
    )
    .filter((booking) => booking.status !== 'cancelled')
}

function isFlight(
  item: PersistedItem,
  bookings: readonly PersistedBooking[],
): boolean {
  return (
    item.category === 'flight' ||
    bookings.some((booking) => booking.type === 'flight')
  )
}

/** No stop holds a flight that leaves before the first day, so its booking does. */
function flightsBeforeTrip(
  trip: TodayTrip,
  phoneZone: string,
  landingZone: string,
): readonly TimedStop[] {
  return (trip.bookings ?? [])
    .filter(({ type, status }) => type === 'flight' && status !== 'cancelled')
    .flatMap((booking) => {
      const details = booking.details as Partial<FlightDetails>
      const departure = localDateTime(details.departure_time)
      if (!departure || departure.date >= firstDate(trip)) return []
      const start = instantAt(departure.date, departure.time, phoneZone)
      const arrival = localDateTime(details.arrival_time)
      const landing =
        arrival && instantAt(arrival.date, arrival.time, landingZone)
      return {
        id: booking.id,
        name: booking.name,
        date: departure.date,
        zone: phoneZone,
        bookings: [booking],
        hasFile: hasFile(trip, booking),
        tickets: ticketsOf(trip, booking),
        flight: { details, leaves: start },
        start,
        end:
          landing && landing > start
            ? landing
            : midnightAfter(departure.date, phoneZone),
      }
    })
    .sort((a, b) => a.start.getTime() - b.start.getTime())
}

export function firstDate({ trip, days }: TodayTrip): string {
  return [trip.start_date, ...days.map((day) => day.date)].sort()[0]
}

export function lastDate({ trip, days }: TodayTrip): string {
  return [trip.end_date, ...days.map((day) => day.date)].sort().at(-1) ?? ''
}
