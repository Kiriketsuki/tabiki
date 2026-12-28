import type { FlightDetails } from '@/domains/booking/models/booking-types'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import { instantAt } from '@/shared/clock'

/** What Today needs to know about the flight of a stop. */
export interface StopFlight {
  readonly details: Partial<FlightDetails>
  /** The real moment of the start. Missing when nobody saved a time. */
  readonly leaves?: Date
}

interface FlightStop {
  /** The local start in the plan, such as `2027-05-10T09:10`. */
  readonly startsAt?: string
  readonly start?: Date
  readonly zone: string
  /** The zone of the stop before, because a flight leaves there. */
  readonly zoneBefore: string
  /** Another stop with the same booking follows, so this one is no landing. */
  readonly hasStopAfter: boolean
}

const LOCAL_DATE_TIME = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/

export function localDateTime(
  value: string | undefined,
): { readonly date: string; readonly time: string } | undefined {
  const [, date, time] = LOCAL_DATE_TIME.exec(value ?? '') ?? []
  return date && time ? { date, time } : undefined
}

export const flightBooking = (
  bookings: readonly PersistedBooking[],
): PersistedBooking | undefined =>
  bookings.find((booking) => booking.type === 'flight')

/**
 * Finds the flight of a stop. The booking says when it leaves. A stop can be the
 * way to the airport, the flight itself, or only the landing.
 */
export function flightOf(
  bookings: readonly PersistedBooking[],
  stop: FlightStop,
): StopFlight | undefined {
  const booking = flightBooking(bookings)
  if (!booking) return undefined
  const details = booking.details as Partial<FlightDetails>
  return { details, leaves: leavesAt(details, stop) }
}

function leavesAt(
  { departure_time, arrival_time }: Partial<FlightDetails>,
  { startsAt, start, zone, zoneBefore, hasStopAfter }: FlightStop,
): Date | undefined {
  const departure = localDateTime(departure_time)
  if (!departure) return start
  const arrival = localDateTime(arrival_time)
  const isLanding =
    !hasStopAfter &&
    arrival !== undefined &&
    startsAt !== undefined &&
    startsAt >= `${arrival.date}T${arrival.time}`
  const planned = instantAt(
    departure.date,
    departure.time,
    isLanding ? zoneBefore : zone,
  )
  if (!start) return planned
  const [first, last] = planned < start ? [planned, start] : [start, planned]
  // A plane that landed did leave, also if the phone has the zone of the landing.
  // A flight that the person moved to a later time is late.
  return isLanding ? first : last
}

/** A person can write "Terminal 2" into the field, and not only "2". */
const without = (word: string, value: string | undefined): string =>
  (value ?? '').trim().replace(new RegExp(`^${word}\\s+`, 'i'), '')

/** One line for a person at the airport, only with what the booking holds. */
export function flightText(
  { details, leaves }: StopFlight,
  now: Date,
): string | undefined {
  if (leaves && leaves <= now) {
    const terminal = without('terminal', details.arrival_terminal)
    return terminal ? `Arrives at terminal ${terminal}` : undefined
  }
  const terminal = without('terminal', details.departure_terminal)
  const seat = without('seat', details.seat)
  if (!terminal) return seat ? `Seat ${seat}` : undefined
  return seat ? `Terminal ${terminal}, seat ${seat}` : `Terminal ${terminal}`
}
