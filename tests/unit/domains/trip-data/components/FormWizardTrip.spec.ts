import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { TripFormData } from '@/domains/trip-data/composables/use-form-builder'
import FormWizardTrip from '@/domains/trip-data/components/FormWizardTrip.vue'

async function openDestinationForm() {
  const wrapper = mount(FormWizardTrip, {
    props: {
      tripData: {
        name: 'Sample trip',
        slug: 'sample-trip-abc123',
        start_date: '',
        end_date: '',
        home_currency: 'EUR',
        destinations: [],
        status: 'active',
      },
    } as never,
  })
  const press = (label: string) =>
    wrapper
      .findAll('button')
      .find((button) => button.text() === label)!
      .trigger('click')
  await press('Add destination')
  const field = (name: string) => wrapper.get(`[placeholder="${name}"]`)
  return { wrapper, press, field }
}

describe('the first step of the trip builder', () => {
  it('hides the short name and names the stages in plain words', async () => {
    const { wrapper } = await openDestinationForm()

    expect(wrapper.html()).not.toContain('sample-trip-abc123')
    expect(wrapper.findAll('#trip-status option').map((o) => o.text())).toEqual(
      ['Planning', 'On the trip', 'Finished'],
    )
  })

  it('shows what belongs in the two number fields', async () => {
    const { wrapper, press, field } = await openDestinationForm()
    expect((field('Latitude').element as HTMLInputElement).value).toBe('')

    await field('Name *').setValue('London')
    await field('Longitude').setValue('-0.12')
    await press('Add')

    expect(wrapper.emitted('addDestination')).toEqual([
      [{ name: 'London', lat: undefined, lng: -0.12 }],
    ])
  })

  it('gives a destination without numbers no coordinates', async () => {
    const { wrapper, press, field } = await openDestinationForm()
    await field('Name *').setValue('London')
    await press('Add')

    expect(wrapper.emitted('addDestination')).toEqual([
      [{ name: 'London', lat: undefined, lng: undefined }],
    ])
  })
})

describe('a coordinate in the list of destinations', () => {
  // The form gets a new list from its parent after each change.
  function mountList() {
    const wrapper = mount(FormWizardTrip, {
      props: {
        tripData: {
          name: 'Sample trip',
          slug: 'sample',
          start_date: '',
          end_date: '',
          home_currency: 'EUR',
          destinations: [{ name: 'London', lat: 0, lng: 0 }],
          status: 'active',
        },
        onUpdate: (partial: object) =>
          wrapper.setProps({
            tripData: { ...tripData(), ...partial },
          }),
      } as never,
    })
    // Plain tsc does not know the properties of a Vue component.
    const tripData = () => wrapper.props('tripData') as TripFormData
    const field = wrapper.get('[placeholder="Longitude"]')
    const element = field.element as HTMLInputElement
    const type = async (text: string) => {
      element.value = ''
      for (const sign of text) {
        element.value += sign
        await field.trigger('input')
      }
    }
    const stored = () => tripData().destinations[0].lng
    return { wrapper, field, element, type, stored }
  }

  it.each([
    ['-0.12', -0.12],
    ['-9.1', -9.1],
    ['-9,1', -9.1],
    ['0', 0],
    ['', undefined],
  ])('keeps the typed text "%s" and stores %s', async (text, value) => {
    const { field, element, type, stored } = mountList()

    await type(text)
    expect(element.value).toBe(text)
    await field.trigger('change')

    expect(element.value).toBe(text)
    expect(stored()).toBe(value)
  })

  it('says so when the text is not a number, and keeps the number', async () => {
    const { wrapper, field, type, stored } = mountList()
    await type('-9.14')
    await field.trigger('change')

    await type('nine')
    await field.trigger('change')

    // A wrong text never becomes 0, because 0 is a real latitude.
    expect(stored()).toBe(-9.14)
    expect(field.attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('Type a number')
  })

  it('takes the minus sign of a map app', async () => {
    const { field, type, stored } = mountList()

    await type('\u22129.14')
    await field.trigger('change')

    expect(stored()).toBe(-9.14)
  })

  it('drops the mark of a new destination that the person cancels', async () => {
    const { wrapper, press, field } = await openDestinationForm()
    await field('Longitude').setValue('nine')
    await field('Longitude').trigger('change')
    expect(wrapper.text()).toContain('Type a number')

    await press('Cancel')

    expect(wrapper.text()).not.toContain('Type a number')
  })

  it('takes a comma in the form for a new destination', async () => {
    const { wrapper, press, field } = await openDestinationForm()

    await field('Name *').setValue('Lisbon')
    await field('Latitude').setValue('38,72')
    await field('Longitude').setValue('-9,14')
    await press('Add')

    expect(wrapper.emitted('addDestination')).toEqual([
      [{ name: 'Lisbon', lat: 38.72, lng: -9.14 }],
    ])
  })
})
