import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Day } from '@/lib/trkip-format'
import DayTimelineCard from '@/domains/trip-data/components/DayTimelineCard.vue'
import FormWizardItems from '@/domains/trip-data/components/FormWizardItems.vue'
import FormWizardReview from '@/domains/trip-data/components/FormWizardReview.vue'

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
    [[stop(2000, 'EUR'), stop(550, 'eur')], 'EUR 25.50'],
    [[stop(1200, 'JPY'), stop(800, 'JPY')], 'JPY 2000'],
    [[stop(2000, 'EUR'), stop(1234, 'BHD')], 'EUR 20.00 + BHD 1.234'],
  ])('adds up the costs of a day', (items, text) => {
    const day = { date: '2027-05-10', day_number: 1, items } as unknown as Day
    const wrapper = mount(DayTimelineCard, { props: { day } })

    expect(wrapper.text()).toContain(text)
  })
})

describe('The trip builder', () => {
  const days = [
    { title: '', cities: [], items: [stop(2000, 'EUR'), stop(1200, 'JPY')] },
  ] as never

  it('shows the costs on both pages', () => {
    const pages = [
      mount(FormWizardItems, { props: { days } }),
      mount(FormWizardReview, {
        props: { days, tripData: { destinations: [] } as never },
      }),
    ]
    for (const page of pages) {
      expect(page.text()).toContain('EUR 20.00')
      expect(page.text()).toContain('JPY 1200')
    }
  })

  const addStop = async (amount: string, currency: string) => {
    const wrapper = mount(FormWizardItems, {
      props: { days: [{ title: '', cities: [], items: [] }] },
    })
    await wrapper.find('.add-item-btn').trigger('click')
    await wrapper.find('.add-item-form input').setValue('Made-up lunch')
    await wrapper.find('[aria-label="Price"]').setValue(amount)
    await wrapper.find('[list="currencies-list"]').setValue(currency)
    await wrapper.find('.add-item-form .btn-primary').trigger('click')
    return wrapper
  }

  it.each([
    ['20', 'EUR', { amount: 2000, currency: 'EUR' }],
    ['20.5', 'eur', { amount: 2050, currency: 'EUR' }],
    ['2000', 'JPY', { amount: 2000, currency: 'JPY' }],
    ['', 'EUR', null],
  ])('saves a typed "%s" %s in minor units', async (amount, code, cost) => {
    const wrapper = await addStop(amount, code)

    expect(wrapper.emitted('addItem')?.[0][1]).toMatchObject({ cost })
  })

  it('says why it does not take half a yen', async () => {
    const wrapper = await addStop('20.5', 'JPY')

    expect(wrapper.find('[role="alert"]').text()).toBe(
      'JPY has no decimals. Write a whole number.',
    )
    expect(wrapper.emitted('addItem')).toBeUndefined()
  })
})
