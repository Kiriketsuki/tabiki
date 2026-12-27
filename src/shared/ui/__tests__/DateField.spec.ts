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

  it('keeps the keyboard of a phone away, because it covers the calendar', () => {
    const input = mountField().find('[data-testid="date-field-input"]')

    expect(input.attributes('inputmode')).toBe('none')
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
    expect(wrapper.text()).toContain('Tabiki cannot read this date')

    vi.advanceTimersByTime(2000)
    await nextTick()

    expect(wrapper.text()).not.toContain('Tabiki cannot read this date')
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

  describe('closes the calendar', () => {
    const panelOf = (wrapper: ReturnType<typeof mountField>) =>
      wrapper.find('[data-testid="date-field-panel"]')

    async function openField() {
      const wrapper = mountField()
      const input = wrapper.get<HTMLInputElement>(
        '[data-testid="date-field-input"]',
      )
      // A tap gives the input the focus first and then clicks on it.
      input.element.focus()
      await input.trigger('click')
      expect(panelOf(wrapper).exists()).toBe(true)
      expect(document.activeElement).toBe(input.element)
      return { wrapper, input }
    }

    it('after Tab from a typed date', async () => {
      const { wrapper, input } = await openField()
      await input.setValue('2026-04-20')
      await input.trigger('keydown', { key: 'Tab' })
      expect(wrapper.emitted('update:modelValue')).toEqual([['2026-04-20']])
      expect(panelOf(wrapper).exists()).toBe(false)
    })

    it('but Tab without a new date goes on to the calendar', async () => {
      const { wrapper, input } = await openField()
      await input.trigger('keydown', { key: 'Tab' })
      expect(panelOf(wrapper).exists()).toBe(true)
    })

    it('after Escape, and the dialog around it stays open', async () => {
      const { wrapper, input } = await openField()
      const onKey = vi.fn()
      window.addEventListener('keydown', onKey)
      await input.trigger('keydown', { key: 'Escape' })
      window.removeEventListener('keydown', onKey)
      expect(panelOf(wrapper).exists()).toBe(false)
      expect(onKey).not.toHaveBeenCalled()
    })

    it('after the click on a day, and not when Safari drops the focus', async () => {
      const { wrapper, input } = await openField()
      const day = wrapper.get('[data-iso="2026-04-20"]')
      await day.trigger('pointerdown')
      await input.trigger('focusout', { relatedTarget: null })
      expect(panelOf(wrapper).exists()).toBe(true)

      await day.trigger('click')
      expect(wrapper.emitted('update:modelValue')).toEqual([['2026-04-20']])
      expect(panelOf(wrapper).exists()).toBe(false)
    })

    it('after the click outside, and not before it', async () => {
      const { wrapper, input } = await openField()
      const outside = document.createElement('button')
      document.body.appendChild(outside)
      await input.setValue('2026-04-20')

      outside.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      outside.focus()
      await nextTick()
      expect(panelOf(wrapper).exists()).toBe(true)

      outside.click()
      await nextTick()
      expect(panelOf(wrapper).exists()).toBe(false)
      expect(wrapper.emitted('update:modelValue')).toEqual([['2026-04-20']])
    })
  })
})
