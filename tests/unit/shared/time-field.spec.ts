import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TimeField from '@/shared/ui/TimeField.vue'

const show = (modelValue = '') => {
  const wrapper = mount(TimeField, {
    props: {
      modelValue,
      label: 'Start',
      inputId: 'start',
      'onUpdate:modelValue': (time: string) =>
        wrapper.setProps({ modelValue: time }),
    },
  })
  const input = wrapper.get('input')
  const times = () =>
    wrapper.emitted('update:modelValue')?.map(([time]) => time)
  return { wrapper, input, times }
}

describe('the time field', () => {
  it.each([
    ['0930', '09:30'],
    ['9:30', '09:30'],
    ['9.30', '09:30'],
    ['930', '09:30'],
    ['23:59', '23:59'],
  ])('takes %s as %s', async (typed, time) => {
    const { input, times } = show()

    await input.setValue(typed)

    expect(times()?.at(-1)).toBe(time)
    expect((input.element as HTMLInputElement).value).toBe(time)
  })

  it('does not change the text while the person still types', async () => {
    const { input } = show()
    const element = input.element as HTMLInputElement

    element.value = '113'
    await input.trigger('input')

    expect(element.value).toBe('113')
  })

  it('takes a time away', async () => {
    const { input, times } = show('09:30')

    await input.setValue('')

    expect(times()?.at(-1)).toBe('')
  })

  it.each(['25:00', '12:75', 'noon'])(
    'keeps "%s" in the field and says one sentence',
    async (typed) => {
      const { wrapper, input, times } = show('09:30')

      await input.setValue(typed)

      expect(times()).toBeUndefined()
      expect((input.element as HTMLInputElement).value).toBe(typed)
      expect(wrapper.get('[role="alert"]').text()).toBe(
        'Tabiki cannot read this time. Write it like 23:50.',
      )
      expect((input.element as HTMLInputElement).validity.valid).toBe(false)
    },
  )

  it('shows a saved value with seconds, and leaves it as it is', async () => {
    const { input, times } = show('17:45:00')

    await input.trigger('change')

    expect((input.element as HTMLInputElement).value).toBe('17:45')
    expect(times()).toBeUndefined()
  })
})
