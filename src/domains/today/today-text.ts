import type { FlightDetails } from '@/domains/booking/models/booking-types'
import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import { localTime } from '@/shared/clock'
import type { TodayPhase, TodayView } from './next-stop'
import type { TimedStop, TodayStop } from './timeline'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]
const MS_PER_MINUTE = 60_000
const EVENING = '18:00'

/** `2027-05-14` as "Fri 14 May". */
export function dayText(date: string): string {
  const day = new Date(`${date}T00:00:00Z`)
  return `${WEEKDAYS[day.getUTCDay()]} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`
}

/** "Tomorrow, Fri 14 May", or only the date when it is further away. */
export function dayAhead(date: string, today: string): string {
  return date === addDaysISO(today, 1)
    ? `Tomorrow, ${dayText(date)}`
    : dayText(date)
}

export function notesTitle(date: string, today: string): string {
  if (date === today) return 'Notes for today'
  if (date === addDaysISO(today, 1)) return 'Notes for tomorrow'
  return `Notes for ${dayText(date)}`
}

export function headlineText(
  phase: TodayPhase,
  today: string,
  tripStart: string,
): string | undefined {
  switch (phase) {
    case 'before':
      return tripStart === addDaysISO(today, 1)
        ? 'The trip starts tomorrow.'
        : `The trip starts on ${dayText(tripStart)}.`
    case 'empty':
      return 'No plan today.'
    case 'done':
      return 'Today is done.'
    case 'over':
      return 'The trip is over.'
    case 'running':
      return undefined
  }
}

/** The words above the large time. */
export function nextLabel(
  { next, nextIsNow, date, phase }: TodayView,
  now: Date,
): string | undefined {
  if (!next) return undefined
  const start = startText(next)
  if (nextIsNow) return `Now, since ${start}`
  if (next.date > date) return dayAhead(next.date, date)
  if (!next.start || !start) return 'Next'
  const word = phase === 'before' && start >= EVENING ? 'Tonight' : 'Next'
  const minutes = (next.start.getTime() - now.getTime()) / MS_PER_MINUTE
  return `${word}, in ${durationText(minutes)}`
}

/** An open end is midnight or the next stop, and nobody planned that. */
export function currentLabel(stop: TimedStop): string {
  const end = endText(stop) ?? landingText(stop)
  return end ? `Now, until ${end}` : `Now, since ${startText(stop)}`
}

export function startText(stop: TodayStop): string | undefined {
  return (
    stop.item?.time_start ?? (stop.start && localTime(stop.start, stop.zone))
  )
}

/** The planned end in the zone of the end. A flight can land in another zone. */
export function endText(stop: TodayStop): string | undefined {
  if (!stop.end) return undefined
  if (stop.item?.time_end) return stop.item.time_end
  return stop.item?.duration ? localTime(stop.end, stop.zone) : undefined
}

/** The landing time of a flight that only a booking holds, as the ticket says it. */
function landingText(stop: TodayStop): string | undefined {
  if (stop.item) return undefined
  const details = stop.bookings.at(0)?.details as
    | Partial<FlightDetails>
    | undefined
  return /T(\d{2}:\d{2})/.exec(details?.arrival_time ?? '')?.[1]
}

/** `150` as "2 h 30 min". A started minute counts as a whole one. */
export function durationText(duration: number): string {
  const total = Math.max(1, Math.ceil(duration))
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  return [hours && `${hours} h`, minutes && `${minutes} min`]
    .filter(Boolean)
    .join(' ')
}
