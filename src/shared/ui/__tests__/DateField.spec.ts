import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import DateField from '../DateField.vue'

describe('DateField', () => {
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  function mountField(props: Record<string, unknown> = {}) {
    return mount(DateField, {
      attachTo: document.body,
      props: {
        modelValue: '2026-04-15',
        ...props,
      },
    })
  }

  it('opens the picker when the surface is clicked', async () => {
    const wrapper = mountField()

    expect(wrapper.find('[data-testid="date-field-panel"]').exists()).toBe(
      false,
    )
    await wrapper.find('[data-testid="date-field-surface"]').trigger('click')
    await nextTick()

    expect(wrapper.find('[data-testid="date-field-panel"]').exists()).toBe(true)
  })

  it('opens the picker when the input receives focus', async () => {
    const wrapper = mountField()

    await wrapper.find('[data-testid="date-field-input"]').trigger('focus')
    await nextTick()

    expect(wrapper.find('[data-testid="date-field-panel"]').exists()).toBe(true)
  })

  it('emits ISO value and Date on Enter with a valid typed date', async () => {
    const wrapper = mountField()
    const input = wrapper.find('[data-testid="date-field-input"]')

    await input.setValue('15/04/2026')
    await input.trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('update:modelValue')).toEqual([['2026-04-15']])
    expect(wrapper.emitted('change')?.[0]?.[0]).toBeInstanceOf(Date)
  })

  it('reverts invalid input on blur outside and shows a transient hint', async () => {
    vi.useFakeTimers()
    const wrapper = mountField()
    const input = wrapper.find('[data-testid="date-field-input"]')
    const outside = document.createElement('button')
    document.body.appendChild(outside)

    await input.setValue('banana')
    await input.trigger('focus')
    await input.trigger('focusout', { relatedTarget: outside })
    await nextTick()

    expect((input.element as HTMLInputElement).value).toBe('2026-04-15')
    expect(wrapper.text()).toContain("Couldn't read that date")

    vi.advanceTimersByTime(2000)
    await nextTick()

    expect(wrapper.text()).not.toContain("Couldn't read that date")
  })

  it('selects a date from the month grid and closes the picker', async () => {
    const wrapper = mountField({ modelValue: '2026-04-15' })

    await wrapper.find('[data-testid="date-field-surface"]').trigger('click')
    await nextTick()

    const buttons = wrapper.findAll('[data-testid="month-grid-day"]')
    const firstAvailable = buttons.find(
      (button) => button.attributes('data-iso') === '2026-04-01',
    )

    expect(firstAvailable).toBeDefined()
    await firstAvailable!.trigger('click')
    await nextTick()

    expect(wrapper.emitted('update:modelValue')).toEqual([['2026-04-01']])
    expect(wrapper.find('[data-testid="date-field-panel"]').exists()).toBe(
      false,
    )
  })
})
