import type { BudgetCategory } from './budget-types'

export interface PersistedBudgetPlan {
  readonly id: string
  readonly trip_id: string
  readonly home_currency: string
  readonly total_amount: number
  readonly created_at: string
  readonly updated_at: string
  readonly [key: string]: unknown
}

export interface PersistedBudgetCategory {
  readonly id: string
  readonly plan_id: string
  readonly category: BudgetCategory
  readonly allocated_amount: number
  readonly currency: string
  readonly [key: string]: unknown
}

export interface PersistedBookingBudgetOverride {
  readonly booking_id: string
  /** 0 = not excluded, 1 = excluded */
  readonly excluded: number
  readonly override_category: BudgetCategory | null
  readonly updated_at: string
  readonly [key: string]: unknown
}

export interface PersistedExchangeRateCache {
  readonly base_currency: string
  readonly target_currency: string
  readonly rate: number
  readonly fetched_at: string
  readonly [key: string]: unknown
}

export interface BudgetPlanInput {
  readonly tripId: string
  readonly homeCurrency: string
  readonly totalAmount: number
  readonly allocations?: Partial<Record<BudgetCategory, number>>
  /** The currency of each amount above. Without one, it is the home currency. */
  readonly allocationCurrencies?: Partial<Record<BudgetCategory, string>>
}

export interface BookingBudgetOverrideInput {
  readonly bookingId: string
  readonly excluded?: boolean
  readonly overrideCategory?: BudgetCategory | null
}

/** A booking that is not in the sums, because the app has no rate for it. */
export interface SkippedBooking {
  readonly id: string
  readonly name: string
  readonly amount: number
  readonly currency: string
}

export interface BudgetSummary {
  readonly total: number
  readonly allocated: Record<BudgetCategory, number>
  readonly actual: Record<BudgetCategory, number>
  readonly remaining: number
  readonly dailyBurnRate: number
  readonly homeCurrency: string
  readonly hasStaleRates: boolean
  /** When the app got the oldest rate in the sums. Null when it used no rate. */
  readonly ratesFetchedAt: string | null
  readonly skippedBookingIds: string[]
  readonly skippedBookings: readonly SkippedBooking[]
}
