import { ref, hasInjectionContext, inject } from 'vue'
import type { Ref } from 'vue'
import { defineStore } from 'pinia'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type {
  PersistedBudgetPlan,
  PersistedBudgetCategory,
  BudgetPlanInput,
  BookingBudgetOverrideInput,
  BudgetSummary,
} from '@/domains/budget/models/persisted'
import type { BudgetCategory } from '@/domains/budget/models/budget-types'
import { BudgetService } from '@/domains/budget/services/BudgetService'

export interface BudgetStoreApi {
  readonly plan: Ref<PersistedBudgetPlan | null>
  readonly categories: Ref<readonly PersistedBudgetCategory[]>
  readonly summary: Ref<BudgetSummary | null>
  readonly loading: Ref<boolean>
  readonly error: Ref<string | null>
  loadForTrip(tripId: string): Promise<void>
  createPlan(input: BudgetPlanInput): Promise<PersistedBudgetPlan>
  updateAllocation(
    planId: string,
    category: BudgetCategory,
    amount: number,
    currency: string,
  ): Promise<void>
  setBookingOverride(input: BookingBudgetOverrideInput): Promise<void>
  deletePlan(planId: string): Promise<void>
  refreshRates(baseCurrency: string): Promise<void>
}

export interface BudgetStoreDependencies {
  readonly db?: ISqliteAdapter | null
  readonly service?: BudgetService
}

export function createBudgetStore(
  deps: BudgetStoreDependencies = {},
): BudgetStoreApi {
  const injectedDb =
    deps.db ?? (hasInjectionContext() ? inject(DB_KEY, null) : null)

  const plan = ref<PersistedBudgetPlan | null>(null)
  const categories = ref<readonly PersistedBudgetCategory[]>([])
  const summary = ref<BudgetSummary | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  let _service: BudgetService | null = null
  function resolveService(): BudgetService {
    if (deps.service) return deps.service
    if (_service) return _service
    if (!injectedDb) throw new Error('Database not available')
    _service = BudgetService.fromDb(injectedDb)
    return _service
  }

  async function loadForTrip(tripId: string): Promise<void> {
    loading.value = true
    error.value = null
    try {
      const svc = resolveService()
      const loadedPlan = await svc.getPlanForTrip(tripId)
      plan.value = loadedPlan
      categories.value = loadedPlan
        ? await svc.getCategoriesForPlan(loadedPlan.id)
        : []
      summary.value = await svc.computeSummary(tripId)
    } catch (reason) {
      error.value =
        reason instanceof Error ? reason.message : 'Failed to load budget'
    } finally {
      loading.value = false
    }
  }

  async function createPlan(
    input: BudgetPlanInput,
  ): Promise<PersistedBudgetPlan> {
    loading.value = true
    error.value = null
    try {
      const svc = resolveService()
      const created = await svc.createPlan(input)
      plan.value = created
      categories.value = await svc.getCategoriesForPlan(created.id)
      summary.value = await svc.computeSummary(input.tripId)
      return created
    } catch (reason) {
      error.value =
        reason instanceof Error ? reason.message : 'Failed to create plan'
      throw reason
    } finally {
      loading.value = false
    }
  }

  async function updateAllocation(
    planId: string,
    category: BudgetCategory,
    amount: number,
    currency: string,
  ): Promise<void> {
    loading.value = true
    error.value = null
    try {
      const svc = resolveService()
      await svc.updateAllocation(planId, category, amount, currency)
      if (plan.value) {
        categories.value = await svc.getCategoriesForPlan(planId)
        summary.value = await svc.computeSummary(plan.value.trip_id)
      }
    } catch (reason) {
      error.value =
        reason instanceof Error ? reason.message : 'Failed to update allocation'
      throw reason
    } finally {
      loading.value = false
    }
  }

  async function setBookingOverride(
    input: BookingBudgetOverrideInput,
  ): Promise<void> {
    loading.value = true
    error.value = null
    try {
      const svc = resolveService()
      await svc.setBookingOverride(input)
      if (plan.value) {
        summary.value = await svc.computeSummary(plan.value.trip_id)
      }
    } catch (reason) {
      error.value =
        reason instanceof Error
          ? reason.message
          : 'Failed to set booking override'
      throw reason
    } finally {
      loading.value = false
    }
  }

  async function deletePlan(planId: string): Promise<void> {
    loading.value = true
    error.value = null
    try {
      const svc = resolveService()
      await svc.deletePlan(planId)
      plan.value = null
      categories.value = []
      summary.value = null
    } catch (reason) {
      error.value =
        reason instanceof Error ? reason.message : 'Failed to delete plan'
      throw reason
    } finally {
      loading.value = false
    }
  }

  async function refreshRates(baseCurrency: string): Promise<void> {
    loading.value = true
    error.value = null
    try {
      const svc = resolveService()
      await svc.currency.refreshRates(baseCurrency)
      if (plan.value) {
        summary.value = await svc.computeSummary(plan.value.trip_id)
      }
    } catch (reason) {
      error.value =
        reason instanceof Error ? reason.message : 'Failed to refresh rates'
      throw reason
    } finally {
      loading.value = false
    }
  }

  return {
    plan,
    categories,
    summary,
    loading,
    error,
    loadForTrip,
    createPlan,
    updateAllocation,
    setBookingOverride,
    deletePlan,
    refreshRates,
  }
}

export const useBudgetStore = defineStore('budget', () => createBudgetStore())
