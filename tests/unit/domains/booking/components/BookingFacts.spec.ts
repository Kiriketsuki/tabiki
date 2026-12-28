import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import BookingFacts from '@/domains/booking/components/BookingFacts.vue'
import { sampleTrip } from '@test/helpers/sample-trip'

it.each([
  { custom_fields: ['Gate 4'] },
  { custom_fields: 'Reception' },
  { custom_fields: { table: { by: 'Window' } } },
])('shows the other facts beside $custom_fields', (details) => {
  const flight = sampleTrip().bookings[0]
  const booking = {
    ...flight,
    notes: 'Meet here',
    details: Object.assign({}, flight.details, details, {
      address: 'Lisbon',
      seat: ['12A', '12B'],
    }),
  }
  const facts = mount(BookingFacts, { props: { booking } })
  expect(facts.text()).toContain('Lisbon')
  expect(facts.text()).toContain('Meet here')
})
