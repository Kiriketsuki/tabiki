import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Day } from '@/lib/trkip-format'
import DayTimelineCard from '@/domains/trip-data/components/DayTimelineCard.vue'

const stop = (amount: number, currency: string) => ({
  id: `${currency}-${amount}`,
  type: 'meal',
  name: 'Made-up lunch',
  time_start: '',
  time_end: '',
  duration: null,
  category: '',
  location: null,
  booked: false,
  cost: { amount, currency },
})

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
})

describe('The import preview', () => {
  it.each([
    [[stop(2000, 'EUR'), stop(550, 'eur')], '€25.50'],
    [[stop(1200, 'JPY'), stop(800, 'JPY')], 'JPY\u00a02,000'],
    [[stop(2000, 'EUR'), stop(1234, 'BHD')], '€20 + BHD\u00a01.234'],
  ])('adds up the costs of a day', (items, text) => {
    const day = { date: '2027-05-10', day_number: 1, items } as unknown as Day
    const wrapper = mount(DayTimelineCard, { props: { day } })

    expect(wrapper.text()).toContain(text)
  })
})
