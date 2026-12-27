import type { BudgetCategory } from '@/domains/budget/models/budget-types'

/** The words that a person reads for the parts of a budget. */
export const BUDGET_CATEGORY_WORDS: Record<BudgetCategory, string> = {
  flights: 'Flights',
  hotels: 'Hotels',
  food: 'Food',
  activities: 'Activities',
  misc: 'Other',
}
