import type { HotelDetails } from '@/domains/booking/models/booking-types'
import type {
  PersistedBooking,
  PersistedBookingAttachment,
} from '@/domains/booking/models/persisted'
import { pointOf } from '@/shared/point'
import type { TodayStop } from './timeline'

export interface StopPlace {
  /** The address, or the place name if it differs from the name of the stop. */
  readonly text?: string
  readonly address?: string
  /** False when the stop has no address, no place name and no coordinates. */
  readonly saved: boolean
}

export interface StopBooking {
  /** Missing when only the mark `booked` in the plan shows the booking. */
  readonly booking?: PersistedBooking
  readonly code?: string
  /** A ticket or another file lies in the booking. */
  readonly hasFile: boolean
  /** The files that Tabiki can show, the documents first. */
  readonly tickets?: readonly PersistedBookingAttachment[]
  /** The number of other bookings that nobody cancelled. */
  readonly more: number
}

export function placeOf(stop: TodayStop): StopPlace {
  const location = stop.item?.location
  const address = filled(location?.address) ?? hotelAddress(stop)
  const name = filled(location?.name)
  return {
    address,
    text: address ?? (name === stop.name.trim() ? undefined : name),
    saved: Boolean(address ?? name ?? pointOf(location)),
  }
}

/** Gives nothing when the stop has no booking at all. */
export function bookingOf(stop: TodayStop): StopBooking | undefined {
  const booking = stop.bookings.at(0)
  if (!booking && !stop.item?.booked) return undefined
  return {
    booking,
    code: filled(booking?.confirmation_code),
    hasFile: stop.hasFile === true,
    tickets: stop.tickets,
    more: Math.max(0, stop.bookings.length - 1),
  }
}

function hotelAddress(stop: TodayStop): string | undefined {
  if (stop.item?.type !== 'stay') return undefined
  const hotel = stop.bookings.find((booking) => booking.type === 'hotel')
  return filled((hotel?.details as Partial<HotelDetails> | undefined)?.address)
}

function filled(value: string | undefined): string | undefined {
  return value?.trim() || undefined
}
