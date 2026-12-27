import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { expect, it } from 'vitest'
import BudgetSetupForm from '@/domains/budget/components/BudgetSetupForm.vue'

it('keeps the currency of a category when the home currency changes', async () => {
  const wrapper = mount(BudgetSetupForm, {
    props: { tripId: 'trip', homeCurrency: 'SGD' },
    global: { plugins: [createPinia()] },
  })
  const [home, flights, hotels, food] = wrapper.findAll('select')
  await food.setValue('JPY')
  await home.setValue('EUR')

  expect(food.element.value).toBe('JPY')
  expect(flights.element.value).toBe('EUR')
  expect(hotels.element.value).toBe('EUR')
})
