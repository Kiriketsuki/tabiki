import { generateNanoid, slugify } from '@/lib/trkip-format/ids/generate-id'

export function generateBudgetPlanId(tripId: string): string {
  const slug = slugify(tripId, 36) || 'plan'
  return `budget-${slug}-${generateNanoid(4)}`
}

export function generateBudgetCategoryId(
  planId: string,
  category: string,
): string {
  return `${planId}-${category}`
}
