import type {
  BookingDetails,
  BookingType,
} from '@/domains/booking/models/booking-types'
import { SAVED_TIME } from '@/shared/ui/saved-time'

/**
 * A booking holds its start and its end in two places: in its own dates and in the details
 * of its kind. A form shows one field for both, with the value that the ticket shows. A
 * save fills both places, so an older version and a trip file read the same moment.
 */
interface Dated {
  readonly type: BookingType
  readonly date_start?: string
  readonly date_end?: string
  readonly details?: BookingDetails
}

interface Moments {
  /** A date, or a date and a time such as "2027-05-09T23:50". */
  readonly start: string
  readonly end: string
}

/** The words of the two fields. The end of a table in a restaurant has no field. */
export const MOMENT_LABELS: Readonly<
  Record<BookingType, readonly [start: string, end?: string]>
> = {
  flight: ['Departure', 'Arrival'],
  hotel: ['Check-in', 'Check-out'],
  restaurant: ['Date'],
  activity: ['Start', 'End'],
  generic: ['Start', 'End'],
}
export const timeLabelOf = (label: string): string =>
  label === 'Date' ? 'Time' : `${label} time`

const MOMENT = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/

/** A trip file can hold 23:50 as the number 2350. Other things are no time at all. */
const textOf = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : ''
const valueIn = (details: BookingDetails | undefined, key: string): unknown =>
  (details as Record<string, unknown> | undefined)?.[key]
const textIn = (details: BookingDetails | undefined, key: string): string =>
  textOf(valueIn(details, key))

const clockOf = (time: string): string | undefined =>
  SAVED_TIME.exec(time)?.[1].padStart(5, '0')

/** The time of a hotel stands alone, and it wins over the time of the date. */
function withTime(date = '', time: string): string {
  const [, day] = MOMENT.exec(date) ?? []
  const clock = clockOf(time)
  if (!clock) return date
  return day ? `${day}T${clock}` : clock
}

/** The two moments that the ticket shows. */
export function momentsOf({
  type,
  date_start = '',
  date_end = '',
  details,
}: Dated): Moments {
  switch (type) {
    case 'flight':
      return {
        start: textIn(details, 'departure_time') || date_start,
        end: textIn(details, 'arrival_time') || date_end,
      }
    case 'hotel':
      return {
        start: withTime(date_start, textIn(details, 'check_in_time')),
        end: withTime(date_end, textIn(details, 'check_out_time')),
      }
    case 'restaurant':
      return {
        start: textIn(details, 'reservation_time') || date_start,
        end: date_end,
      }
    default:
      return { start: date_start, end: date_end }
  }
}

const isMoment = (value: string): boolean => value === '' || MOMENT.test(value)

/** A text such as "from 3 pm" has its own field, because it is no time on a clock. */
export const isOddTime = (time: unknown): boolean =>
  textOf(time).trim() !== '' && !SAVED_TIME.test(textOf(time))

/** Writes both moments to both places. A text that is no date stays in the details. */
export function withMoments<T extends Dated>(
  booking: T,
  { start, end }: Moments,
): T {
  const { type, details } = booking
  const dates = {
    ...(isMoment(start) && { date_start: start }),
    ...(isMoment(end) && { date_end: end }),
  }
  /** What the person sees did not change, so the data stays as the file had it. */
  const fill = (key: string, text: string): unknown =>
    textIn(details, key) === text ? valueIn(details, key) : text
  const fillClock = (key: string, moment: string): unknown => {
    const old = valueIn(details, key)
    const clock = MOMENT.exec(moment)?.[2] ?? SAVED_TIME.exec(moment)?.[1]
    // A saved time can have a zone, and only a new time replaces it.
    if (clock) return clockOf(textOf(old)) === clock ? old : clock
    return isOddTime(old) || textOf(old) === '' ? old : undefined
  }
  const inDetails: Readonly<Partial<Record<BookingType, object>>> = {
    flight: {
      departure_time: fill('departure_time', start),
      arrival_time: fill('arrival_time', end),
    },
    restaurant: { reservation_time: fill('reservation_time', start) },
    hotel: {
      check_in_time: fillClock('check_in_time', start),
      check_out_time: fillClock('check_out_time', end),
    },
  }
  return { ...booking, ...dates, details: { ...details, ...inDetails[type] } }
}
