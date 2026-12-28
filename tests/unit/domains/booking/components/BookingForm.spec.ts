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

describe('A date without a time in the booking form', () => {
  // The date and time field shows nothing for such a date. Save must keep it.
  it('keeps the start and the end when nobody changes them', async () => {
    const wrapper = mount(BookingForm, {
      props: {
        tripId: 'trip',
        items: [],
        days: [],
        booking: {
          id: 'booking',
          trip_id: 'trip',
          type: 'flight',
          created_at: '2027-04-27T12:00:00Z',
          updated_at: '2027-04-27T12:00:00Z',
          status: 'confirmed',
          name: 'Made-up flight',
          date_start: '2027-05-10',
          date_end: '2027-05-11',
          details: {
            airline: 'Example Air',
            flight_number: 'EX101',
            departure_time: '2027-05-09T23:50',
            arrival_time: '2027-05-10T09:10',
          },
        },
      },
      global: { plugins: [createPinia()] },
    })
    await wrapper.find('form').trigger('submit')

    expect(wrapper.emitted('save')?.[0][0]).toMatchObject({
      date_start: '2027-05-10',
      date_end: '2027-05-11',
    })
  })
})

describe('A date without a time in the fields of the booking form', () => {
  const mountDated = (date_start: string) =>
    mount(BookingForm, {
      props: {
        tripId: 'trip',
        items: [],
        days: [],
        booking: {
          id: 'booking',
          trip_id: 'trip',
          type: 'hotel',
          created_at: '2027-04-27T12:00:00Z',
          updated_at: '2027-04-27T12:00:00Z',
          status: 'confirmed',
          name: 'Made-up hotel',
          date_start,
          details: { property_name: 'Made-up hotel' },
        },
      },
      global: { plugins: [createPinia()] },
    })
  const input = (wrapper: ReturnType<typeof mountDated>) =>
    field(wrapper as unknown as ReturnType<typeof mountForm>, 'Start')
      .element as HTMLInputElement

  it('shows the date', () => {
    const start = input(mountDated('2027-05-10'))

    expect(start.type).toBe('date')
    expect(start.value).toBe('2027-05-10')
  })

  it('keeps the field with a time for a date with a time', () => {
    const start = input(mountDated('2027-05-10T15:00'))

    expect(start.type).toBe('datetime-local')
    expect(start.value).toBe('2027-05-10T15:00')
  })

  it('lets the person add a time to the date', async () => {
    const wrapper = mountDated('2027-05-10')

    await wrapper
      .get('button[aria-label="Add a time to Start"]')
      .trigger('click')

    expect(input(wrapper).type).toBe('datetime-local')
    expect(input(wrapper).value).toBe('2027-05-10T00:00')
  })
})
