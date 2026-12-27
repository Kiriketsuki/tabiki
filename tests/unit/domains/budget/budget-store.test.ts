import { afterEach, describe, expect, it, vi } from 'vitest'
import { createBudgetStore } from '@/domains/budget/stores/budget-store'
import type { BudgetService } from '@/domains/budget/services/BudgetService'

const setUp = (failure: Error) => {
  const summary = { total: 5000, remaining: 5000 }
  const store = createBudgetStore({
    service: {
      getPlanForTrip: () => Promise.resolve({ id: 'plan', trip_id: 'trip' }),
      getCategoriesForPlan: () => Promise.resolve([]),
      computeSummary: () => Promise.resolve(summary),
      updateRates: () => Promise.reject(failure),
    } as unknown as BudgetService,
  })
  return { store, summary }
}

it('hides the technical reason when the budget does not open', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const store = createBudgetStore({
    service: {
      getPlanForTrip: () => Promise.reject(new Error('no such table')),
    } as unknown as BudgetService,
  })

  await store.loadForTrip('trip')

  expect(store.error.value).toBe(
    'Tabiki could not open the budget. Reload the page.',
  )
  vi.restoreAllMocks()
})

describe('The budget when the app cannot save new rates', () => {
  afterEach(() => vi.restoreAllMocks())

  it.each<[string, Error, number]>([
    ['a full phone', new DOMException('', 'QuotaExceededError'), 1],
    ['another failure', new Error('broken'), 0],
  ])('stays on the screen after %s', async (_name, failure, messages) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const showMessage = vi.fn()
    window.addEventListener('tabiki:storage-full', showMessage)
    const { store, summary } = setUp(failure)
    await store.loadForTrip('trip')

    await store.updateRates('trip')

    window.removeEventListener('tabiki:storage-full', showMessage)
    expect(showMessage).toHaveBeenCalledTimes(messages)
    expect(store.summary.value).toEqual(summary)
    expect(store.error.value).toBeNull()
    expect(store.loading.value).toBe(false)
  })
})
