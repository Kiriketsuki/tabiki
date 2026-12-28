import { dayText } from '@/domains/today/today-text'
import { countText } from '@/domains/booking/services/booking-words'
import type { PersistedBooking } from '@/domains/booking/models/persisted'

export interface TicketWords {
  /** The company that the person looks for at the desk. */
  company: string
  /** The seller, when it is not the company above. */
  otherCompany: string
  /** What the person says or shows. Empty when the heading already says it. */
  main: string
  times: readonly (readonly [label: string, value: string])[]
}

const DATE_AND_TIME = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/

/** `2027-05-09T23:50` as "Sun 9 May, 23:50". Other text stays as it is. */
function momentWords(value = '', time = ''): string {
  const match = value.match(DATE_AND_TIME)
  if (!match || Number.isNaN(Date.parse(`${match[1]}T00:00:00Z`))) {
    return [value, time].filter(Boolean).join(', ')
  }
  return [dayText(match[1]), time || match[2]].filter(Boolean).join(', ')
}

export function ticketWords(booking: PersistedBooking): TicketWords {
  // An old or imported booking can hold no details at all.
  const details = (booking.details ?? {}) as unknown as Record<string, unknown>
  const text = (key: string) =>
    typeof details[key] === 'string' ? details[key] : ''
  const count = (key: string, one: string, many: string) =>
    typeof details[key] === 'number' ? countText(details[key], one, many) : ''
  const start = booking.date_start
  const end = booking.date_end
  const provider = booking.provider ?? ''

  const byType = () => {
    switch (booking.type) {
      case 'flight':
        return {
          main: text('flight_number'),
          times: [
            ['Departure', momentWords(text('departure_time') || start)],
            ['Arrival', momentWords(text('arrival_time') || end)],
          ],
        }
      case 'hotel':
        return {
          main: text('property_name'),
          times: [
            ['Check-in', momentWords(start, text('check_in_time'))],
            ['Check-out', momentWords(end, text('check_out_time'))],
            ['Room', text('room_type')],
          ],
        }
      case 'restaurant':
        return {
          main: text('restaurant_name'),
          times: [
            ['Time', momentWords(text('reservation_time') || start)],
            ['People', count('party_size', 'person', 'people')],
          ],
        }
      case 'activity':
        return {
          main: text('venue'),
          times: [
            ['Date', momentWords(start)],
            ['Entry', text('time_slot')],
            ['Tickets', count('ticket_count', 'ticket', 'tickets')],
          ],
        }
      default:
        return {
          main: provider,
          times: [
            ['Start', momentWords(start)],
            ['End', momentWords(end)],
          ],
        }
    }
  }

  const { main, times } = byType()
  const company =
    booking.type === 'flight' ? text('airline') || provider : provider
  return {
    company: booking.type === 'generic' ? '' : company,
    otherCompany: provider && provider !== company ? provider : '',
    main: main === booking.name ? '' : main,
    times: times.filter(([, value]) => value) as [string, string][],
  }
}

/** The moment to sort by. A flight can leave on the day before the day of its booking. */
export function startOf(booking: PersistedBooking): string {
  const details = (booking.details ?? {}) as unknown as Record<string, unknown>
  const exact = details['departure_time'] || details['reservation_time']
  return typeof exact === 'string' && DATE_AND_TIME.test(exact)
    ? exact
    : (booking.date_start ?? '')
}

const TIME_LABELS = ['Departure', 'Time', 'Date', 'Start']

/** The two days of a stay, as "Mon 10 to Fri 14 May". */
function stayWords(start?: string, end?: string): string {
  const from = momentWords(start?.slice(0, 10))
  const to = momentWords(end?.slice(0, 10))
  if (!from || !to || from === to) return from || to
  const sameMonth = start!.slice(0, 7) === end!.slice(0, 7)
  return `${sameMonth ? from.slice(0, from.lastIndexOf(' ')) : from} to ${to}`
}

/** The one line in the list that says when a booking is. */
export function whenWords(booking: PersistedBooking): string {
  if (booking.type === 'hotel') {
    return stayWords(booking.date_start, booking.date_end)
  }
  const first = ticketWords(booking).times.find(([label]) =>
    TIME_LABELS.includes(label),
  )
  return first?.[1] ?? ''
}
