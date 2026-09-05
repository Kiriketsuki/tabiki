import type { BookingType } from '@/domains/booking/models/booking-types'

export type BudgetCategory =
  | 'flights'
  | 'hotels'
  | 'food'
  | 'activities'
  | 'misc'

export const BUDGET_CATEGORIES: readonly BudgetCategory[] = [
  'flights',
  'hotels',
  'food',
  'activities',
  'misc',
] as const

export function inferCategoryFromBookingType(
  type: BookingType,
): BudgetCategory {
  switch (type) {
    case 'flight':
      return 'flights'
    case 'hotel':
      return 'hotels'
    case 'activity':
      return 'activities'
    case 'restaurant':
      return 'food'
    case 'generic':
    default:
      return 'misc'
  }
}

export function isBudgetCategory(value: unknown): value is BudgetCategory {
  return (
    typeof value === 'string' &&
    (BUDGET_CATEGORIES as readonly string[]).includes(value)
  )
}
