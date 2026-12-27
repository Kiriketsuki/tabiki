import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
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
      [{ name: 'London', lat: 0, lng: -0.12 }],
    ])
  })
})
