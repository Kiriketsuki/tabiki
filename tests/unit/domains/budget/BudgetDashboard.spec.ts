import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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

const show = (
  allocated: Record<string, number>,
  actual: Record<string, number>,
) => {
  const sum = (amounts: Record<string, number>) =>
    Object.values(amounts).reduce((total, amount) => total + amount, 0)
  store.summary = {
    total: 1800,
    allocated,
    actual,
    remaining: 1800 - sum(actual),
    dailyBurnRate: 107.14,
    homeCurrency: 'SGD',
  }
  return mount(BudgetDashboard, {
    props: { tripId: 'trip' },
    global: { stubs: { RateNotes: true } },
  })
}

describe('the budget on the paper map', () => {
  let wrapper: ReturnType<typeof show>
  beforeEach(() => {
    wrapper = show(
      { flights: 300, hotels: 750, food: 400 },
      { flights: 336, hotels: 980, food: 100 },
    )
  })

  const row = (name: string) =>
    wrapper.findAll('.budget-row').find((item) => item.text().startsWith(name))!
  const filled = (name: string) =>
    (row(name).get('.budget-scale > span').element as HTMLElement).style
      .inlineSize

  it('says the currency at the two large sums and not in the rows', () => {
    const large = wrapper.findAll('.budget-first dd').map((sum) => sum.text())
    expect(large).toEqual(['SGD 1,416', 'SGD 384'])
    expect(wrapper.get('.budget-rows').text()).not.toContain('SGD')
  })

  it('writes the cents only when there are some', () => {
    expect(wrapper.text()).not.toContain('.00')
    expect(show({ food: 10 }, { food: 2.5 }).text()).toContain('7.50 left')
  })

  it('plans a day in whole units', () => {
    expect(wrapper.text()).toContain('107')
    expect(wrapper.text()).not.toContain('107.14')
  })

  it('says in words how much each row has left or is over', () => {
    expect(row('Flights').text()).toContain('36 over')
    expect(row('Flights').text()).toContain('Spent 336, planned 300')
    expect(row('Food').text()).toContain('300 left')
  })

  it('fills each scale bar as far as the money went', () => {
    expect(filled('Food')).toBe('25%')
    expect(filled('Hotels')).toBe('100%')
    expect(filled('Activities')).toBe('0%')
    expect(row('Hotels').classes()).toContain('budget-over')
    expect(wrapper.find('svg.budget-ring').exists()).toBe(false)
  })

  it('names what costs more than planned', () => {
    expect(wrapper.text()).toContain(
      'Flights and hotels cost more than you planned.',
    )
    expect(show({ food: 10 }, { food: 20 }).text()).toContain(
      'Food costs more than you planned.',
    )
  })

  it('offers to change the budget', async () => {
    const change = wrapper
      .findAll('button')
      .find((button) => button.text() === 'Change')!
    await change.trigger('click')

    expect(wrapper.emitted('setup-clicked')).toHaveLength(1)
  })
})
