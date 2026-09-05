import type { TrkipBudgetPlan } from '@/lib/trkip-format/types/budget'
import type {
  PersistedBudgetPlan,
  PersistedBudgetCategory,
} from '@/domains/budget/models/persisted'
import type { BudgetCategory } from '@/domains/budget/models/budget-types'
import {
  generateBudgetPlanId,
  generateBudgetCategoryId,
} from '@/domains/budget/models/ids'

export function mapBudget(
  plan: TrkipBudgetPlan,
  tripId: string,
  now: string,
): {
  budget_plan: PersistedBudgetPlan
  budget_categories: PersistedBudgetCategory[]
} {
  const id = generateBudgetPlanId(tripId)
  const budget_plan: PersistedBudgetPlan = {
    id,
    trip_id: tripId,
    home_currency: plan.home_currency,
    total_amount: plan.total_amount,
    created_at: now,
    updated_at: now,
  }
  const budget_categories: PersistedBudgetCategory[] = plan.categories.map(
    (cat) => ({
      id: generateBudgetCategoryId(id, cat.category),
      plan_id: id,
      category: cat.category as BudgetCategory,
      allocated_amount: cat.allocated_amount,
      currency: plan.home_currency,
    }),
  )
  return { budget_plan, budget_categories }
}

export function reverseMapBudget(
  plan: PersistedBudgetPlan,
  categories: readonly PersistedBudgetCategory[],
): TrkipBudgetPlan {
  return {
    home_currency: plan.home_currency,
    total_amount: plan.total_amount,
    categories: categories.map((cat) => ({
      category:
        cat.category as TrkipBudgetPlan['categories'][number]['category'],
      allocated_amount: cat.allocated_amount,
    })),
  }
}

export function budgetPlanToRow(
  plan: PersistedBudgetPlan,
): Record<string, unknown> {
  return {
    id: plan.id,
    trip_id: plan.trip_id,
    home_currency: plan.home_currency,
    total_amount: plan.total_amount,
    created_at: plan.created_at,
    updated_at: plan.updated_at,
  }
}

export function budgetCategoryToRow(
  cat: PersistedBudgetCategory,
): Record<string, unknown> {
  return {
    id: cat.id,
    plan_id: cat.plan_id,
    category: cat.category,
    allocated_amount: cat.allocated_amount,
    currency: cat.currency,
  }
}
