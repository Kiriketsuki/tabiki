import type {
  BookingStatus,
  BookingType,
} from '@/domains/booking/models/booking-types'
import type { ItemType } from '@/lib/trkip-format/types/day'

export interface StopBookingState {
  readonly type: BookingType
  readonly status: BookingStatus
}

export interface FixableStop {
  readonly type: ItemType
  readonly category?: string
  readonly booked?: boolean
  /** The choice of the planner. The app reads it from the extra fields. */
  readonly fixed?: unknown
}

export function hasBooking(
  stop: FixableStop,
  bookings: readonly StopBookingState[],
): boolean {
  return stop.booked === true || bookings.some(isActive)
}

/** The app never moves a fixed stop by itself. Section 3 of the F6.2 design. */
export function isFixedStop(
  stop: FixableStop,
  bookings: readonly StopBookingState[],
): boolean {
  if (typeof stop.fixed === 'boolean') return stop.fixed
  const isFlight =
    stop.category === 'flight' ||
    bookings.some((booking) => booking.type === 'flight' && isActive(booking))
  if (isFlight) return true
  // A hotel desk has no exact minute.
  return stop.type !== 'stay' && hasBooking(stop, bookings)
}

function isActive(booking: StopBookingState): boolean {
  return booking.status !== 'cancelled'
}
