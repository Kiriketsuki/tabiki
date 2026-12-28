import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import EmptyBudgetState from '@/domains/budget/components/EmptyBudgetState.vue'

const context = {
  readOnly: false,
  trip: { home_currency: 'SGD' },
  bookings: [] as unknown[],
}
vi.mock('@/domains/trip/composables/use-trip-read-only', () => ({
  useTripReadOnly: () => context.readOnly,
}))
vi.mock('@/domains/trip/stores/trip-context-store', () => ({
  useTripContextStore: () => context,
}))

const show = () => mount(EmptyBudgetState, { props: { tripId: 'trip' } })
const money = (amount: number, currency: string) =>
  new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount)

describe('the budget tab before a budget', () => {
  beforeEach(() => {
    context.bookings = [
      { cost_amount: 240, cost_currency: 'EUR' },
      { cost_amount: 700, cost_currency: 'eur' },
      { cost_amount: 5000, cost_currency: 'JPY' },
    ]
  })

  it('says first what the bookings cost, one sum for each currency', () => {
    const wrapper = show()

    expect(wrapper.get('.budget-empty__sum').text()).toBe(
      `${money(940, 'EUR')} + ${money(5000, 'JPY')}`,
    )
    expect(wrapper.text()).toContain('Your bookings cost')
    expect(wrapper.text()).toContain('Set a budget to see what is left.')
    expect(wrapper.get('button').text()).toBe('Set up budget')
  })

  it('tells a viewer that there is no budget, and what the bookings cost', () => {
    context.readOnly = true
    const wrapper = show()
    context.readOnly = false

    expect(wrapper.text()).toContain('This trip has no budget')
    expect(wrapper.text()).toContain('Your bookings cost')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('says that there is no budget when no booking has a price', () => {
    context.bookings = [{ cost_currency: 'EUR' }]

    const wrapper = show()

    expect(wrapper.text()).toContain('No budget set up yet')
    expect(wrapper.text()).not.toContain('Your bookings cost')
  })
})
