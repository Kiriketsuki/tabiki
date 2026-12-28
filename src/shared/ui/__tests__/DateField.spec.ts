import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import DateField from '../DateField.vue'

describe('DateField', () => {
  enableAutoUnmount(afterEach)
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountField(props: Record<string, unknown> = {}) {
    return mount(DateField, {
      attachTo: document.body,
      props: {
        modelValue: '2026-04-15',
        label: 'End',
        inputId: 'end',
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

  it('reads the example that an empty field shows', async () => {
    const wrapper = mountField({ modelValue: '' })
    const input = wrapper.get('[data-testid="date-field-input"]')
    const example = input.attributes('placeholder')!.replace('for example ', '')
    expect(example).toBe('2 Apr 2027')
    await input.setValue(example)
    await input.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['2027-04-02'])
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

  /** The two functions that the field has for a form. */
  const formOf = (wrapper: ReturnType<typeof mountField>) =>
    wrapper.vm as unknown as {
      commit: (min?: string) => string | null
      focus: () => void
    }
  const inputOf = (wrapper: ReturnType<typeof mountField>) =>
    wrapper.get<HTMLInputElement>('[data-testid="date-field-input"]')

  const wordsOf = (wrapper: ReturnType<typeof mountField>) =>
    wrapper.find('[data-testid="date-field-words"]')

  it('shows a saved date in words and keeps the ISO text in the input', async () => {
    const wrapper = mountField({ modelValue: '2027-05-10' })
    expect(wordsOf(wrapper).text()).toBe('Mon 10 May 2027')
    expect(wordsOf(wrapper).attributes('aria-hidden')).toBe('true')
    expect(inputOf(wrapper).element.value).toBe('2027-05-10')

    await inputOf(wrapper).setValue('12/05/2027')
    expect(wordsOf(wrapper).exists()).toBe(false)
    await inputOf(wrapper).trigger('keydown', { key: 'Enter' })
    expect(wordsOf(wrapper).text()).toBe('Wed 12 May 2027')
  })

  it('marks the first day of the trip and the days up to the chosen one', async () => {
    const wrapper = mountField({
      modelValue: '2026-04-15',
      min: '2026-04-12',
      tripStart: '2026-04-12',
    })
    await wrapper.get('[data-testid="date-field-surface"]').trigger('click')
    const marked = (kind: string) =>
      wrapper
        .findAll(`.month-grid__day--${kind}`)
        .map((day) => day.attributes('data-iso'))
    expect(marked('start')).toEqual(['2026-04-12'])
    expect(marked('between')).toEqual(['2026-04-13', '2026-04-14'])
    expect(marked('selected')).toEqual(['2026-04-15'])
  })

  it.each([
    ['no date', { modelValue: '' }],
    ['a text that is no date', { modelValue: '2027-02-30' }],
    ['a date that is too early', { min: '2026-04-16' }],
  ])('shows no words for %s', (_, props) => {
    expect(wordsOf(mountField(props)).exists()).toBe(false)
  })

  it.each([
    ['2027-02-30', 'Tabiki cannot read this date. Write it like 2027-05-10.'],
    ['', 'Tabiki cannot read this date.'],
    ['+123456789d', 'Tabiki cannot read this date.'],
    ['2026-04-09', 'This date is too early.'],
  ])('keeps the wrong text "%s" and says why', async (text, reason) => {
    const wrapper = mountField({ min: '2026-04-10' })
    const input = inputOf(wrapper)
    await input.setValue(text)
    await input.trigger('focusout', { relatedTarget: document.body })

    expect(input.element.value).toBe(text)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    const alert = wrapper.get('[role="alert"]')
    expect(alert.text()).toContain(reason)
    expect(alert.text()).toContain('The first date that works is 2026-04-10.')
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(input.attributes('aria-describedby')).toBe(alert.attributes('id'))

    await input.setValue('2026-04-20')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('gives a form the text that the person sees', async () => {
    const wrapper = mountField()
    await inputOf(wrapper).setValue('20 Apr 2026')
    expect(formOf(wrapper).commit()).toBe('2026-04-20')
    expect(formOf(wrapper).commit('2026-04-21')).toBeNull()
    await inputOf(wrapper).setValue('banana')
    expect(formOf(wrapper).commit()).toBeNull()
  })

  it('checks its date again when the first date that works moves', async () => {
    const wrapper = mountField({ min: '2026-04-10' })
    await wrapper.setProps({ min: '2026-04-16' })
    expect(wrapper.get('[role="alert"]').text()).toContain('2026-04-16')
    await wrapper.setProps({ min: '2026-04-10' })
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('takes a missing year from the date that the field has', async () => {
    const wrapper = mountField({ modelValue: '2031-05-10' })
    await inputOf(wrapper).setValue('18/5')
    expect(formOf(wrapper).commit()).toBe('2031-05-18')
  })

  it('opens on the first month with a free day', async () => {
    const wrapper = mountField({ min: '2026-07-05' })
    await wrapper.get('[data-testid="date-field-surface"]').trigger('click')
    expect(wrapper.get('.month-grid__label').text()).toBe('July 2026')
  })

  it('shows a month with a free day when that month moves meanwhile', async () => {
    const wrapper = mountField({ min: '2026-04-10' })
    await wrapper.get('[data-testid="date-field-surface"]').trigger('click')
    await wrapper.setProps({ min: '2027-04-10' })
    expect(wrapper.get('.month-grid__label').text()).toBe('April 2027')
    expect(
      wrapper.get('[data-iso="2027-04-10"]').attributes('disabled'),
    ).toBeUndefined()
  })

  it('stays closed when the person returns to the window', async () => {
    const wrapper = mountField()
    const input = inputOf(wrapper)
    formOf(wrapper).focus()
    // The browser sends both events, and the active element stays the same.
    await input.trigger('focusout', { relatedTarget: null })
    await input.trigger('focus')
    expect(wrapper.find('[data-testid="date-field-panel"]').exists()).toBe(
      false,
    )
  })

  it('the icon opens and closes the calendar', async () => {
    const wrapper = mountField()
    const icon = wrapper.get('[data-testid="date-field-icon-button"]')
    for (const isOpen of [true, false]) {
      await icon.trigger('click')
      expect(icon.attributes('aria-expanded')).toBe(String(isOpen))
      expect(wrapper.find('[data-testid="date-field-panel"]').exists()).toBe(
        isOpen,
      )
    }
  })

  describe('with a keyboard', () => {
    async function openGrid(props: Record<string, unknown> = {}) {
      const wrapper = mountField(props)
      await inputOf(wrapper).trigger('keydown', { key: 'ArrowDown' })
      await nextTick()
      return wrapper
    }
    const activeDay = () =>
      (document.activeElement as HTMLElement | null)?.dataset['iso']

    it('stops at one day with Tab', async () => {
      const wrapper = await openGrid()
      expect(activeDay()).toBe('2026-04-15')
      expect(
        wrapper
          .findAll('[data-testid="month-grid-day"][tabindex="0"]')
          .map((day) => day.attributes('data-iso')),
      ).toEqual(['2026-04-15'])
    })

    it.each([
      ['ArrowRight', '2026-04-16'],
      ['ArrowLeft', '2026-04-14'],
      ['ArrowDown', '2026-04-22'],
      ['ArrowUp', '2026-04-08'],
      ['PageDown', '2026-05-15'],
      ['PageUp', '2026-03-15'],
    ])('moves with %s to %s', async (key, date) => {
      const wrapper = await openGrid()
      await wrapper.get('[data-iso="2026-04-15"]').trigger('keydown', { key })
      await nextTick()
      expect(activeDay()).toBe(date)
    })

    it('goes to the next month, and not before the first day', async () => {
      const wrapper = await openGrid({
        modelValue: '2026-04-30',
        min: '2026-04-29',
      })
      const press = async (day: string, key: string) => {
        await wrapper.get(`[data-iso="${day}"]`).trigger('keydown', { key })
        await nextTick()
      }
      await press('2026-04-30', 'ArrowRight')
      expect(activeDay()).toBe('2026-05-01')
      await press('2026-05-01', 'ArrowUp')
      expect(activeDay()).toBe('2026-04-29')
    })

    it('reads each day with its full date and its state', async () => {
      const wrapper = await openGrid()
      const day = wrapper.get('[data-iso="2026-04-15"]')
      expect(day.attributes('aria-label')).toBe('Wednesday, 15 April 2026')
      expect(day.attributes('aria-pressed')).toBe('true')
      const other = wrapper.get('[data-iso="2026-04-16"]')
      expect(other.attributes('aria-pressed')).toBe('false')
      expect(
        wrapper
          .get('[data-testid="date-field-icon-button"]')
          .attributes('aria-label'),
      ).toBe('Open the calendar for End')
    })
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

    // In Safari the page has the focus after a click on a button.
    it.each([
      ['the field', () => document.activeElement],
      ['the page', () => document.body],
    ])(
      'after Escape in %s, and the dialog around it stays open',
      async (_name, target) => {
        const { wrapper, input } = await openField()
        const onKey = vi.fn()
        window.addEventListener('keydown', onKey)
        const event = { key: 'Escape', bubbles: true, cancelable: true }
        target()?.dispatchEvent(new KeyboardEvent('keydown', event))
        await nextTick()
        expect(panelOf(wrapper).exists()).toBe(false)
        expect(document.activeElement).toBe(input.element)
        expect(onKey).not.toHaveBeenCalled()

        // The next Escape belongs to the dialog.
        target()?.dispatchEvent(new KeyboardEvent('keydown', event))
        expect(onKey).toHaveBeenCalledOnce()
        window.removeEventListener('keydown', onKey)
      },
    )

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

    it('never when the page moves between the press and the click', async () => {
      const { wrapper, input } = await openField()
      await input.trigger('pointerdown')
      await wrapper.get('[data-iso="2026-04-20"]').trigger('click')
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()

      await input.trigger('pointerdown')
      document.body.click()
      await nextTick()
      expect(panelOf(wrapper).exists()).toBe(true)

      document.body.click()
      await nextTick()
      expect(panelOf(wrapper).exists()).toBe(false)
    })

    it('at once when the press gives the focus to another text field', async () => {
      const { wrapper, input } = await openField()
      const [other, radio] = ['text', 'radio'].map((type) => {
        const field = document.createElement('input')
        field.type = type
        document.body.appendChild(field)
        return field
      })
      await input.setValue('2026-04-20')
      other.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      // The click of a radio button still comes, so the page must not move.
      radio.focus()
      await nextTick()
      expect(panelOf(wrapper).exists()).toBe(true)

      input.element.focus()
      other.focus()
      await nextTick()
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
