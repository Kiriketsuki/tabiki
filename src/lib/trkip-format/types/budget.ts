export type TrkipBudgetCategory =
  | 'flights'
  | 'hotels'
  | 'food'
  | 'activities'
  | 'misc'

export interface TrkipBudgetCategoryAllocation {
  readonly category: TrkipBudgetCategory
  /** Allocated amount in the plan's home currency */
  readonly allocated_amount: number
}

export interface TrkipBudgetPlan {
  /** ISO 4217 currency code for the budget home currency */
  readonly home_currency: string
  /** Total trip budget in home currency */
  readonly total_amount: number
  /** Per-category allocations */
  readonly categories: readonly TrkipBudgetCategoryAllocation[]
}
