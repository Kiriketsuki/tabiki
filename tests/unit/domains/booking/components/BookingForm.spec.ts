import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import BookingForm from '@/domains/booking/components/BookingForm.vue'

const field = (wrapper: ReturnType<typeof mountForm>, label: string) => {
  const found = wrapper
    .findAll('label')
    .find((element) => element.text().startsWith(label))!
  return wrapper.find(`[id="${found.attributes('for')}"]`)
}

const mountForm = () =>
  mount(BookingForm, {
    props: { tripId: 'trip', items: [], days: [] },
    global: { plugins: [createPinia()] },
  })

describe('The currency in the booking form', () => {
  it.each([
    [' eur ', 'EUR'],
    ['JPY', 'JPY'],
    ['  ', undefined],
  ])('saves "%s" as %s', async (typed, saved) => {
    const wrapper = mountForm()
    await field(wrapper, 'Name').setValue('Made-up flight')
    await field(wrapper, 'Currency').setValue(typed)
    await wrapper.find('form').trigger('submit')

    expect(wrapper.emitted('save')?.[0][0]).toMatchObject({
      name: 'Made-up flight',
      cost_currency: saved,
    })
  })
})
