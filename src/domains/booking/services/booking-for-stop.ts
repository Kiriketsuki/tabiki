import type {
  BookingDetails,
  BookingType,
} from '@/domains/booking/models/booking-types'
import type { BookingWriteInput } from '@/domains/booking/services/BookingService'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'

const TYPE_OF_STOP: Readonly<Partial<Record<string, BookingType>>> = {
  stay: 'hotel',
  meal: 'restaurant',
  activity: 'activity',
}

/** The details of a new booking, before the person fills them in. */
export function emptyDetails(
  type: BookingType,
  name = '',
  time = '',
): BookingDetails {
  switch (type) {
    case 'flight':
      return {
        airline: '',
        flight_number: '',
        departure_time: time,
        arrival_time: '',
      }
    case 'hotel':
      return { property_name: name }
    case 'activity':
      return { venue: name }
    case 'restaurant':
      return { restaurant_name: name, reservation_time: time, party_size: 1 }
    case 'generic':
    default:
      return { custom_fields: {} }
  }
}

/** The booking for a stop that only has the mark "booked" in the plan. */
export function bookingForStop(
  tripId: string,
  stop: PersistedItem,
  day: PersistedDay | undefined,
): BookingWriteInput {
  const type =
    stop.category === 'flight'
      ? 'flight'
      : (TYPE_OF_STOP[stop.type] ?? 'generic')
  const start =
    day && (stop.time_start ? `${day.date}T${stop.time_start}` : day.date)
  return {
    trip_id: tripId,
    type,
    status: 'confirmed',
    name: stop.name,
    date_start: start,
    details: emptyDetails(type, stop.name, stop.time_start ? start : ''),
  }
}
