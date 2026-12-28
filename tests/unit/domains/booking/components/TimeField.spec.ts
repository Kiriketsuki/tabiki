import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import BookingForm from '@/domains/booking/components/BookingForm.vue'
import TimeField from '@/domains/booking/components/TimeField.vue'

const show = (modelValue: string) =>
  mount(TimeField, {
    props: { modelValue, label: 'Check-in time', inputId: 'check-in' },
  })
const type = async (wrapper: ReturnType<typeof show>, text: string) => {
  await wrapper.get('input').setValue(text)
  await wrapper.get('input').trigger('change')
}

describe('a time field after a wrong time', () => {
  it.each(['15:00', ''])(
    'takes the old value "%s" again without a message',
    async (old) => {
      const wrapper = show(old)

      await type(wrapper, '25:00')
      await type(wrapper, old)

      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
      expect(wrapper.get('input').element.validity.valid).toBe(true)
    },
  )

  it('shows other old text as a whole', () => {
    const input = show('from 15:00').get('input').element

    expect(input.value).toBe('from 15:00')
  })
})

describe('a time that a trip file holds as a number', () => {
  it.each([
    ['flight', 'departure_time'],
    ['restaurant', 'reservation_time'],
    ['hotel', 'check_in_time'],
  ] as const)('opens the form of a %s and keeps it', async (kind, key) => {
    const wrapper = mount(BookingForm, {
      props: {
        tripId: 'trip',
        items: [],
        days: [],
        booking: {
          id: 'booking',
          trip_id: 'trip',
          type: kind,
          created_at: '2027-04-27T12:00:00Z',
          updated_at: '2027-04-27T12:00:00Z',
          status: 'confirmed',
          name: 'Made-up booking',
          details: { [key]: 2350 } as never,
        },
      },
      global: { plugins: [createPinia()] },
    })

    expect(
      wrapper.findAll('input').map((input) => input.element.value),
    ).toContain('2350')
    await wrapper.find('form').trigger('submit')
    expect(wrapper.emitted('save')?.[0][0]).toMatchObject({
      details: { [key]: 2350 },
    })
  })
})
