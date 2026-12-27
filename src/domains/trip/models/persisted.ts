import type { TripStatus } from '@/lib/trkip-format/types/trip'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'
import type {
  PersistedBooking,
  PersistedBookingAttachment,
  PersistedBookingItemLink,
} from '@/domains/booking/models/persisted'
import type {
  PersistedBookingBudgetOverride,
  PersistedBudgetPlan,
  PersistedBudgetCategory,
} from '@/domains/budget/models/persisted'

export interface PersistedTrip {
  readonly id: string
  readonly slug: string
  readonly format_version: string
  readonly name: string
  readonly start_date: string
  readonly end_date: string
  readonly home_currency: string
  readonly status: TripStatus
  readonly body: string
  readonly created_at: string
  readonly updated_at: string
  readonly [key: string]: unknown
}

export interface PersistedDestination {
  readonly id: string
  readonly trip_id: string
  readonly name: string
  readonly lat?: number
  readonly lng?: number
  readonly country?: string
  readonly sort_order: number
  readonly [key: string]: unknown
}

export interface PersistedDay {
  readonly id: string
  readonly trip_id: string
  readonly format_version: string
  readonly date: string
  readonly day_number: number
  readonly title?: string
  readonly cities?: readonly string[]
  readonly body: string
  readonly [key: string]: unknown
}

export interface FullTrip {
  readonly trip: PersistedTrip
  readonly destinations: readonly PersistedDestination[]
  readonly days: readonly PersistedDay[]
  readonly items: readonly PersistedItem[]
  readonly bookings?: readonly PersistedBooking[]
  readonly booking_links?: readonly PersistedBookingItemLink[]
  readonly booking_attachments?: readonly PersistedBookingAttachment[]
  readonly pins?: readonly PersistedPin[]
  readonly tags: readonly string[]
  readonly budget_plan?: PersistedBudgetPlan
  readonly budget_categories?: readonly PersistedBudgetCategory[]
  /** How a booking counts in the budget, if the person chose it by hand. */
  readonly booking_budget_overrides?: readonly PersistedBookingBudgetOverride[]
}
