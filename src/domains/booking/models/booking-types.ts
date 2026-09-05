export type BookingType =
  | 'flight'
  | 'hotel'
  | 'activity'
  | 'restaurant'
  | 'generic'

export type BookingStatus = 'pending' | 'confirmed' | 'cancelled'

export interface FlightDetails {
  readonly airline: string
  readonly flight_number: string
  readonly departure_terminal?: string
  readonly arrival_terminal?: string
  readonly departure_time: string
  readonly arrival_time: string
  readonly seat?: string
  readonly cabin_class?: string
}

export interface HotelDetails {
  readonly property_name: string
  readonly check_in_time?: string
  readonly check_out_time?: string
  readonly room_type?: string
  readonly address?: string
  readonly phone?: string
}

export interface ActivityDetails {
  readonly venue: string
  readonly time_slot?: string
  readonly ticket_count?: number
  readonly special_instructions?: string
}

export interface RestaurantDetails {
  readonly restaurant_name: string
  readonly reservation_time: string
  readonly party_size: number
  readonly dietary_notes?: string
}

export interface GenericDetails {
  readonly custom_fields: Record<string, string>
}

export type BookingDetails =
  | FlightDetails
  | HotelDetails
  | ActivityDetails
  | RestaurantDetails
  | GenericDetails

export const BOOKING_TYPES: readonly BookingType[] = [
  'flight',
  'hotel',
  'activity',
  'restaurant',
  'generic',
] as const

export const BOOKING_STATUSES: readonly BookingStatus[] = [
  'pending',
  'confirmed',
  'cancelled',
] as const

export const STATUS_TRANSITIONS: Readonly<
  Record<BookingStatus, readonly BookingStatus[]>
> = {
  pending: ['pending', 'confirmed', 'cancelled'],
  confirmed: ['confirmed', 'cancelled'],
  cancelled: ['cancelled'],
}

export function isBookingType(value: unknown): value is BookingType {
  return (
    typeof value === 'string' &&
    (BOOKING_TYPES as readonly string[]).includes(value)
  )
}

export function isBookingStatus(value: unknown): value is BookingStatus {
  return (
    typeof value === 'string' &&
    (BOOKING_STATUSES as readonly string[]).includes(value)
  )
}

export function canTransitionBookingStatus(
  from: BookingStatus,
  to: BookingStatus,
): boolean {
  return STATUS_TRANSITIONS[from].includes(to)
}
