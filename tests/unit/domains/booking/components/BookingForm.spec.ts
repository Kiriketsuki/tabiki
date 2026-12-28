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
  const value = (wrapper: ReturnType<typeof mountDated>, label: string) =>
    (
      field(wrapper as unknown as ReturnType<typeof mountForm>, label)
        .element as HTMLInputElement | undefined
    )?.value
  const hasTimeField = (wrapper: ReturnType<typeof mountDated>) =>
    wrapper.findAll('label').some((label) => label.text() === 'Check-in time')
  const type = async (
    wrapper: ReturnType<typeof mountDated>,
    label: string,
    text: string,
  ) => {
    const input = field(
      wrapper as unknown as ReturnType<typeof mountForm>,
      label,
    )
    await input.setValue(text)
    await input.trigger('keydown', { key: 'Enter' })
  }
  const saved = async (wrapper: ReturnType<typeof mountDated>) => {
    await wrapper.find('form').trigger('submit')
    return wrapper.emitted('save')?.[0][0] as { date_start?: string }
  }

  it('shows the date, and no time that nobody gave', () => {
    const wrapper = mountDated('2027-05-10')

    expect(value(wrapper, 'Check-in')).toBe('2027-05-10')
    expect(wrapper.text()).toContain('Mon 10 May 2027')
    expect(hasTimeField(wrapper)).toBe(false)
  })

  it('shows a date with a time in two fields, on a clock of 24 hours', () => {
    const wrapper = mountDated('2027-05-10T23:50')

    expect(value(wrapper, 'Check-in')).toBe('2027-05-10')
    expect(value(wrapper, 'Check-in time')).toBe('23:50')
  })

  it('keeps a saved value as it is when nobody changes it', async () => {
    for (const kept of [
      '2027-05-10',
      '2027-05-10T23:50',
      '2027-05-10T23:50:00',
    ]) {
      expect((await saved(mountDated(kept))).date_start).toBe(kept)
    }
  })

  it('shows an empty time field after Add a time, and saves no time yet', async () => {
    const wrapper = mountDated('2027-05-10')

    await wrapper
      .get('button[aria-label="Add a time to Check-in"]')
      .trigger('click')

    expect(value(wrapper, 'Check-in time')).toBe('')
    expect((await saved(wrapper)).date_start).toBe('2027-05-10')
  })

  it.each([
    ['7:05', '07:05'],
    ['2350', '23:50'],
    ['23.50', '23:50'],
  ])('reads the time %s as %s', async (typed, time) => {
    const wrapper = mountDated('2027-05-10T09:00')

    await type(wrapper, 'Check-in time', typed)
    await field(
      wrapper as unknown as ReturnType<typeof mountForm>,
      'Check-in time',
    ).trigger('change')

    expect((await saved(wrapper)).date_start).toBe(`2027-05-10T${time}`)
  })

  it('does not save while a time is unreadable', async () => {
    const wrapper = mountDated('2027-05-10T09:00')
    const time = field(
      wrapper as unknown as ReturnType<typeof mountForm>,
      'Check-in time',
    )

    await time.setValue('25:00')
    await time.trigger('change')
    await wrapper.find('form').trigger('submit')

    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.text()).toContain('Write it like 23:50.')
  })

  it('keeps the time when the date changes, and takes an empty date', async () => {
    const wrapper = mountDated('2027-05-10T23:50')

    await type(wrapper, 'Check-in', '2027-05-12')
    expect((await saved(wrapper)).date_start).toBe('2027-05-12T23:50')

    const emptied = mountDated('2027-05-10')
    await type(emptied, 'Check-in', '')
    expect((await saved(emptied)).date_start).toBeUndefined()
  })
})

describe('A saved time that is no full date, in the booking form', () => {
  const mountTable = (reservation_time: string) =>
    mount(BookingForm, {
      props: {
        tripId: 'trip',
        items: [],
        days: [],
        booking: {
          id: 'booking',
          trip_id: 'trip',
          type: 'restaurant',
          created_at: '2027-04-27T12:00:00Z',
          updated_at: '2027-04-27T12:00:00Z',
          status: 'confirmed',
          name: 'Made-up table',
          details: {
            restaurant_name: 'Made-up table',
            reservation_time,
            party_size: 2,
          },
        },
      },
      global: { plugins: [createPinia()] },
    })

  it.each(['19:00', 'in the evening', '2027-02-30'])(
    'shows "%s", and a save keeps it',
    async (kept) => {
      const wrapper = mountTable(kept)

      const shown = wrapper.findAll('input').map((input) => input.element.value)
      expect(shown).toContain(kept)

      await wrapper.find('form').trigger('submit')
      expect(wrapper.emitted('save')?.[0][0]).toMatchObject({
        details: { reservation_time: kept },
      })
    },
  )
})

describe('A change in the booking form', () => {
  const open = () =>
    mount(BookingForm, {
      props: {
        tripId: 'trip',
        items: [],
        days: [],
        booking: {
          id: 'booking',
          trip_id: 'trip',
          type: 'generic',
          created_at: '',
          updated_at: '',
          status: 'confirmed',
          name: 'Made-up booking',
          date_start: '2027-05-10T09:10',
          details: { custom_fields: {} },
        },
      },
      global: { plugins: [createPinia()] },
    })

  it.each([
    ['Name', 'Other name'],
    ['Start time', '7:'],
    ['Start time', '09:20'],
    ['Start', '2027-05-1'],
    ['Start', '2027-05-12'],
  ])('counts in the field %s with "%s"', async (label, typed) => {
    const wrapper = open()
    expect(wrapper.vm.isChanged).toBe(false)
    const input = field(wrapper, label).element as HTMLInputElement
    const old = input.value
    // The person types and has not left the field, so no change event comes.
    input.value = typed
    await field(wrapper, label).trigger('input')
    expect(wrapper.vm.isChanged).toBe(true)

    input.value = old
    await field(wrapper, label).trigger('input')
    expect(wrapper.vm.isChanged).toBe(false)
  })
})

describe('The short form of a booking', () => {
  const mountWith = (booking?: object) =>
    mount(BookingForm, {
      props: {
        tripId: 'trip',
        items: [],
        days: [],
        booking: booking && {
          id: 'booking',
          trip_id: 'trip',
          type: 'flight',
          status: 'confirmed',
          name: 'Made-up flight',
          created_at: '',
          updated_at: '',
          ...booking,
        },
      } as InstanceType<typeof BookingForm>['$props'],
      global: { plugins: [createPinia()] },
      attachTo: document.body,
    })
  const labels = (wrapper: ReturnType<typeof mountWith>) =>
    wrapper.findAll('label').map((label) => label.text())
  const isOpen = (wrapper: ReturnType<typeof mountWith>) =>
    (wrapper.get('details').element as HTMLDetailsElement).open
  const EMPTY = { airline: '', flight_number: '' }
  const TIMES = {
    departure_time: '2027-05-09T23:50',
    arrival_time: '2027-05-10T09:10',
  }

  it('says that the name is missing only after a try to save', async () => {
    const wrapper = mountWith()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    await wrapper.get('form').trigger('submit')
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'Give the booking a name.',
    )
    expect(document.activeElement?.id).toBe('booking-name')
    expect(wrapper.emitted('save')).toBeUndefined()
    wrapper.unmount()
  })

  it.each([
    ['flight', 'Departure', 'Arrival', 'Airline', 'Flight to Lisbon'],
    ['hotel', 'Check-in', 'Check-out', 'Company', 'Hotel in Lisbon'],
    ['activity', 'Start', 'End', 'Company', 'Visit to the aquarium'],
    ['generic', 'Start', 'End', 'Company', 'Train to Porto'],
    ['restaurant', 'Date', undefined, 'Company', 'Dinner in Alfama'],
  ])('asks each thing once for %s', async (...row) => {
    const [kind, start, end, company, example] = row
    const wrapper = mountWith()
    await wrapper.get('#booking-kind').setValue(kind)
    expect(wrapper.get('#booking-name').attributes('placeholder')).toBe(
      `for example ${example}`,
    )
    const words = labels(wrapper)
    const known = ['Departure', 'Arrival', 'Check-in', 'Check-out']
    const dates = words.filter((word) =>
      [...known, 'Start', 'End', 'Date'].includes(word),
    )
    expect(dates).toEqual([start, end].filter(Boolean))
    expect(
      words.filter((word) => ['Airline', 'Company'].includes(word)),
    ).toEqual([company])
    wrapper.unmount()
  })

  it.each([
    [
      'closed for the name and the times',
      { details: { ...EMPTY, ...TIMES } },
      false,
    ],
    ['open for a seat', { details: { ...EMPTY, seat: '14A' } }, true],
    ['open for a note', { notes: 'Window', details: EMPTY }, true],
  ])('is %s', (_name, booking, open) => {
    const wrapper = mountWith(booking)
    expect(isOpen(wrapper)).toBe(open)
    wrapper.unmount()
  })

  it.each([
    ['the company', { provider: 'Example Air' }, '', 'Example Air'],
    ['the airline', {}, 'Example Air', 'Example Air'],
    [
      'the seller',
      { provider: 'Example Travel' },
      'Example Air',
      'Example Travel',
    ],
  ])('keeps %s of a flight', async (_name, fields, airline, provider) => {
    const wrapper = mountWith({ ...fields, details: { ...EMPTY, airline } })
    // The ticket shows a seller, so a person can correct it here.
    expect(labels(wrapper).includes('Booked with')).toBe(
      provider === 'Example Travel',
    )
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')?.[0][0]).toMatchObject({
      provider,
      details: { airline: 'Example Air' },
    })
    wrapper.unmount()
  })
})
