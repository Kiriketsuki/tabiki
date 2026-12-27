import type { Trip, ValidationIssue } from '@/lib/trkip-format'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { readBudget } from '@/domains/trip-data/mappers/readable-blocks'

export const BUDGET_KEPT = 'BUDGET_KEPT'

/**
 * Finds a budget that the app cannot take from the file. If the currency changes
 * and the file has no amount for a saved category, the saved amount would stand
 * in the wrong currency. The saved budget then stays, and the person sees why.
 */
export function findBudgetConflict(
  existing: FullTrip,
  incoming: Trip,
): ValidationIssue | null {
  const saved = existing.budget_plan
  const { budget } = readBudget(incoming.budget)
  if (!saved || !budget || saved.home_currency === budget.home_currency) {
    return null
  }
  const held = new Set<string>(budget.categories.map((entry) => entry.category))
  const missing = (existing.budget_categories ?? [])
    .filter(
      (entry) => entry.allocated_amount !== 0 && !held.has(entry.category),
    )
    .map((entry) => entry.category)
  if (missing.length === 0) return null
  return {
    code: BUDGET_KEPT,
    severity: 'warning',
    field: 'budget',
    message: `Your budget stays in ${saved.home_currency}. The file has a budget in ${budget.home_currency}, but no amount for: ${missing.join(', ')}.`,
  }
}
