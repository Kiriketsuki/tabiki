import { plainReason } from '@/domains/trip-data/services/plain-error'
import { storageAdvice } from '@/shared/db/storage-full'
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
import { logger } from '@/shared/logger'

const SAVE_FAILED = 'Tabiki could not save the budget. Try again.'

export interface BudgetStoreApi {
  readonly plan: Ref<PersistedBudgetPlan | null>
  readonly categories: Ref<readonly PersistedBudgetCategory[]>
  readonly summary: Ref<BudgetSummary | null>
  readonly loading: Ref<boolean>
  readonly error: Ref<string | null>
  loadForTrip(tripId: string): Promise<void>
  createPlan(input: BudgetPlanInput): Promise<PersistedBudgetPlan>
  updatePlan(
    planId: string,
    input: BudgetPlanInput,
  ): Promise<PersistedBudgetPlan>
  updateAllocation(
    planId: string,
    category: BudgetCategory,
    amount: number,
    currency: string,
  ): Promise<void>
  setBookingOverride(input: BookingBudgetOverrideInput): Promise<void>
  deletePlan(planId: string): Promise<void>
  updateRates(tripId: string): Promise<void>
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

  /** The last trip that a person opened. A slow answer for another one is late. */
  let openTripId: string | null = null

  async function loadForTrip(tripId: string): Promise<void> {
    openTripId = tripId
    loading.value = true
    error.value = null
    try {
      const svc = resolveService()
      const loadedPlan = await svc.getPlanForTrip(tripId)
      const loadedCategories = loadedPlan
        ? await svc.getCategoriesForPlan(loadedPlan.id)
        : []
      const loadedSummary = await svc.computeSummary(tripId)
      if (openTripId !== tripId) return
      plan.value = loadedPlan
      categories.value = loadedCategories
      summary.value = loadedSummary
    } catch (reason) {
      if (openTripId !== tripId) return
      error.value = plainReason(
        reason,
        'Tabiki could not open the budget. Reload the page.',
      )
    } finally {
      if (openTripId === tripId) loading.value = false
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
      error.value = plainReason(reason, SAVE_FAILED)
      throw reason
    } finally {
      loading.value = false
    }
  }

  async function updatePlan(
    planId: string,
    input: BudgetPlanInput,
  ): Promise<PersistedBudgetPlan> {
    loading.value = true
    error.value = null
    try {
      const svc = resolveService()
      const changed = await svc.updatePlan(planId, input)
      plan.value = changed
      categories.value = await svc.getCategoriesForPlan(planId)
      summary.value = await svc.computeSummary(input.tripId)
      return changed
    } catch (reason) {
      error.value = plainReason(reason, SAVE_FAILED)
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
      error.value = plainReason(reason, SAVE_FAILED)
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
      error.value = plainReason(reason, SAVE_FAILED)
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
      error.value = plainReason(
        reason,
        'Tabiki could not delete the budget. Try again.',
      )
      throw reason
    } finally {
      loading.value = false
    }
  }

  /** Works in the background. A failure leaves the budget as it is. */
  async function updateRates(tripId: string): Promise<void> {
    try {
      const svc = resolveService()
      if (!(await svc.updateRates(tripId))) return
      // The new rates are for all trips, and the person can have opened another.
      const current = plan.value?.trip_id
      if (!current) return
      const updated = await svc.computeSummary(current)
      if (plan.value?.trip_id === current) summary.value = updated
    } catch (reason) {
      // The app shows its own message for a full phone. Any other failure needs
      // none, because the budget says how old its rates are.
      if (!storageAdvice(reason)) {
        logger.error('Tabiki could not get new exchange rates.', reason)
      }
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
    updatePlan,
    updateAllocation,
    setBookingOverride,
    deletePlan,
    updateRates,
  }
}

export const useBudgetStore = defineStore('budget', () => createBudgetStore())
