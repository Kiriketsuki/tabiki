import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import BudgetDashboard from '@/domains/budget/components/BudgetDashboard.vue'

const store = {
  loading: false,
  error: null,
  plan: { id: 'plan' },
  summary: undefined as unknown,
  loadForTrip: () => Promise.resolve(),
  updateRates: () => Promise.resolve(),
}
vi.mock('@/domains/budget/stores/budget-store', () => ({
  useBudgetStore: () => store,
}))

/** How far the drawing reaches from its centre at 50, 50. */
function reachOf(shape: Element): number {
  const radius =
    shape.getAttribute('r') ??
    / A (\d+)/.exec(shape.getAttribute('d') ?? '')?.[1]
  return Number(radius) + Number(shape.getAttribute('stroke-width')) / 2
}

describe('the ring chart of the budget', () => {
  it.each([
    ['with a plan', { food: 300, hotels: 700 }],
    ['with one category', { food: 300 }],
    ['without a plan', {}],
  ])('fits into its box %s', (_name, allocated) => {
    store.summary = {
      total: 1000,
      allocated,
      actual: {},
      remaining: 1000,
      dailyBurnRate: 0,
      homeCurrency: 'EUR',
    }
    const ring = mount(BudgetDashboard, {
      props: { tripId: 'trip' },
      global: { stubs: { RateNotes: true } },
    }).get('svg.budget-ring').element
    const [left, top, width, height] = (ring.getAttribute('viewBox') ?? '')
      .split(' ')
      .map(Number)
    const shapes = [...ring.querySelectorAll('circle, path')]
    expect(shapes.length).toBeGreaterThan(0)
    for (const shape of shapes) {
      const reach = reachOf(shape)
      expect(reach).toBeGreaterThan(0)
      expect(left).toBeLessThanOrEqual(50 - reach)
      expect(top).toBeLessThanOrEqual(50 - reach)
      expect(left + width).toBeGreaterThanOrEqual(50 + reach)
      expect(top + height).toBeGreaterThanOrEqual(50 + reach)
    }
  })
})
