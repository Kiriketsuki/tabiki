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

export interface BookingAttachment {
  readonly id: string
  readonly kind: 'document' | 'photo'
  readonly filename: string
  readonly mime_type: string
  readonly file_path: string
  readonly thumbnail_path?: string
  readonly size_bytes: number
  readonly created_at?: string
  readonly [key: string]: unknown
}

/** How a booking counts in the budget, if the person chose it by hand. */
export interface BookingBudget {
  /** The cost does not count in the budget. */
  readonly excluded?: boolean
  /** The part of the budget that the cost goes to. Null: as the type says. */
  readonly category?:
    | 'flights'
    | 'hotels'
    | 'food'
    | 'activities'
    | 'misc'
    | null
}

export interface Booking {
  readonly id: string
  readonly type: BookingType
  readonly status?: BookingStatus
  readonly name: string
  readonly confirmation_code?: string
  readonly provider?: string
  readonly date_start?: string
  readonly date_end?: string
  readonly cost_amount?: number
  readonly cost_currency?: string
  readonly notes?: string
  readonly details: BookingDetails
  readonly item_ids?: readonly string[]
  readonly attachments?: readonly BookingAttachment[]
  readonly budget?: BookingBudget | null
  readonly created_at?: string
  readonly updated_at?: string
  readonly [key: string]: unknown
}
