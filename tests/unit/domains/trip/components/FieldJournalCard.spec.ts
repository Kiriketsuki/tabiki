import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { expect, it } from 'vitest'
import FieldJournalCard from '@/domains/trip/components/FieldJournalCard.vue'
import { sampleTrip } from '@test/helpers/sample-trip'

it('shows both trips when one date is unreadable', async () => {
  const { trip } = sampleTrip()
  const other = { ...trip, id: 'porto', name: 'Porto', start_date: 'soon' }
  const rows = [other, trip].map((trip, index) => ({
    trip,
    number: index + 1,
    continent: 'Europe',
    tags: [],
  }))
  const list = mount(FieldJournalCard, {
    global: { plugins: [createPinia()] },
    props: {
      rows,
      filtered: rows,
      highlightedTripId: null,
      year: 2027,
      continents: [],
      tags: [],
    },
  })
  const [first, second] = list.findAll('li button')
  expect(first.text()).toContain('soon to 2027-05-16')
  expect(second.text()).toContain('10 to 16 May 2027')
  expect(second.text()).not.toContain('7 days')
  await second.trigger('click')
  expect(list.emitted('select-trip')).toEqual([[trip]])
})
