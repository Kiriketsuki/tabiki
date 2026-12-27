import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import BookingBudgetPill from '@/domains/budget/components/BookingBudgetPill.vue'

describe('BookingBudgetPill', () => {
  it.each([
    [40, /^Hotels: ?EUR 60\.00 left$/],
    [130, /^Hotels: ?EUR 30\.00 too much$/],
  ])('says what is left after %i of 100', async (spent, text) => {
    const wrapper = mount(BookingBudgetPill, {
      props: {
        booking: { id: 'b1', type: 'hotel' },
        summary: {
          skippedBookingIds: [],
          allocated: { hotels: 100 },
          actual: { hotels: spent },
          homeCurrency: 'EUR',
        },
      } as never,
    })
    const shown = () => wrapper.text().replace(/\s+/g, ' ')
    expect(shown()).toMatch(text)

    await wrapper.find('button').trigger('click')
    expect(shown()).toMatch(text)
  })

  it('has a close button with a name and a 44 px target', async () => {
    const wrapper = mount(BookingBudgetPill, {
      props: {
        booking: { id: 'b1', type: 'hotel' },
        summary: {
          skippedBookingIds: [],
          allocated: { accommodation: 100 },
          actual: { accommodation: 40 },
          homeCurrency: 'EUR',
        },
      } as never,
    })
    await wrapper.find('button').trigger('click')

    const close = wrapper.find('button[aria-label="Close budget details"]')
    expect(close.exists()).toBe(true)
    expect(close.classes()).toEqual(expect.arrayContaining(['h-11', 'w-11']))
    await close.trigger('click')
    expect(wrapper.find('[aria-label="Close budget details"]').exists()).toBe(
      false,
    )
  })
})
