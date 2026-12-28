import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import NewTripModal from '@/domains/trip/components/NewTripModal.vue'
import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import { localDate, phoneTimeZone, setClockOffset } from '@/shared/clock'
import { PHONES, resetPhone, setPhone } from '@test/helpers/phone-time'

vi.mock('@/shared/ui/DateField.vue', () => ({
  default: {
    props: ['modelValue', 'min', 'required'],
    emits: ['update:modelValue'],
    methods: {
      commit(this: { modelValue: string }, min = '') {
        return this.modelValue >= min ? this.modelValue : null
      },
      focus() {},
      hasTypedDate: () => false,
    },
    template:
      '<input type="text" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
}))

// Headless UI Dialog uses ResizeObserver internally; jsdom does not provide it.
if (typeof globalThis.ResizeObserver === 'undefined') {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(globalThis as any).ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
}
if (typeof globalThis.IntersectionObserver === 'undefined') {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(globalThis as any).IntersectionObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): [] {
      return []
    }
  }
}

const todayISO = (): string => localDate(new Date(), phoneTimeZone())
const tomorrowISO = (): string => addDaysISO(todayISO(), 1)

/** The question "Where to?" is a search field between the name and the dates. */
const NAME_AND_DATES = 'input:not([type=search])'

async function mountModal(open: boolean) {
  const wrapper = mount(NewTripModal, {
    props: { open },
    attachTo: document.body,
  })
  await nextTick()
  await nextTick()
  return wrapper
}

function panel(): HTMLElement | null {
  return document.querySelector('.new-trip-modal__panel')
}

describe('NewTripModal (F10.2) — New Trip requires explicit name and dates', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('Scenario: Starting a new trip — modal opens with name, start date, end date fields', async () => {
    await mountModal(true)
    const p = panel()
    expect(p).not.toBeNull()
    if (!p) return

    const inputs = p.querySelectorAll<HTMLInputElement>(NAME_AND_DATES)
    expect(inputs).toHaveLength(3)
    expect(inputs[0].getAttribute('type')).toBe('text')
    expect(inputs[1].getAttribute('type')).toBe('text')
    expect(inputs[2].getAttribute('type')).toBe('text')

    expect(p.querySelectorAll('input[type=search]')).toHaveLength(1)

    // Defaults: today → tomorrow
    expect(inputs[1].value).toBe(todayISO())
    expect(inputs[2].value).toBe(tomorrowISO())

    // Title copy
    expect(p.textContent).toContain('New trip')
  })

  it.each(PHONES)(
    'starts on the date of the phone, $place',
    async ({ today, tomorrow, ...phone }) => {
      setPhone(phone)
      try {
        await mountModal(true)
        const inputs =
          panel()!.querySelectorAll<HTMLInputElement>(NAME_AND_DATES)
        expect(inputs[1].value).toBe(today)
        expect(inputs[2].value).toBe(tomorrow)
      } finally {
        resetPhone()
      }
    },
  )

  it('starts on the real date also during a test day', async () => {
    setClockOffset(30 * 24 * 60 * 60 * 1000)
    try {
      await mountModal(true)
      const inputs = panel()!.querySelectorAll<HTMLInputElement>(NAME_AND_DATES)
      expect(inputs[1].value).toBe(todayISO())
      expect(inputs[2].value).toBe(tomorrowISO())
    } finally {
      setClockOffset(0)
    }
  })

  describe('the end of the trip follows the start', () => {
    const dates = () =>
      [...panel()!.querySelectorAll<HTMLInputElement>(NAME_AND_DATES)].slice(
        1,
        3,
      )
    const choose = async (index: 0 | 1, date: string) => {
      dates()[index].value = date
      dates()[index].dispatchEvent(new Event('input'))
      await nextTick()
    }
    const shown = () => dates().map(({ value }) => value)

    it('keeps one day while nobody chose an end', async () => {
      await mountModal(true)
      await choose(0, '2027-02-10')
      expect(shown()).toEqual(['2027-02-10', '2027-02-11'])
      await choose(0, '2027-01-31')
      expect(shown()).toEqual(['2027-01-31', '2027-02-01'])
    })

    it('leaves a chosen end alone when the start still fits', async () => {
      await mountModal(true)
      await choose(1, '2027-02-14')
      await choose(0, '2027-02-10')
      expect(shown()).toEqual(['2027-02-10', '2027-02-14'])
    })

    it('keeps the length when the start goes past a chosen end', async () => {
      await mountModal(true)
      await choose(0, '2027-02-10')
      await choose(1, '2027-02-14')
      await choose(0, '2027-03-01')
      expect(shown()).toEqual(['2027-03-01', '2027-03-05'])

      // It was a wrong tap, and the corrected start brings the chosen end back.
      await choose(0, '2027-02-12')
      expect(shown()).toEqual(['2027-02-12', '2027-02-14'])
    })
  })

  it('Scenario: Submitting the new trip modal emits (name, start_date, end_date) trimmed', async () => {
    const wrapper = await mountModal(true)
    const p = panel()!
    const inputs = p.querySelectorAll<HTMLInputElement>(NAME_AND_DATES)

    inputs[0].value = '  Kyoto Winter  '
    inputs[0].dispatchEvent(new Event('input'))
    inputs[1].value = '2026-12-20'
    inputs[1].dispatchEvent(new Event('input'))
    inputs[2].value = '2026-12-28'
    inputs[2].dispatchEvent(new Event('input'))
    await nextTick()

    const submit = p.querySelector<HTMLButtonElement>('button[type="submit"]')!
    expect(submit.disabled).toBe(false)
    submit.click()
    await nextTick()

    const emitted = wrapper.emitted('submit')
    expect(emitted).toHaveLength(1)
    expect(emitted?.[0]?.[0]).toEqual({
      name: 'Kyoto Winter',
      start_date: '2026-12-20',
      end_date: '2026-12-28',
    })
  })

  it('gives words that are not in the list as a goal without a place', async () => {
    const wrapper = await mountModal(true)
    const p = panel()!
    const [name] = p.querySelectorAll<HTMLInputElement>(NAME_AND_DATES)
    const goal = p.querySelector<HTMLInputElement>('input[type=search]')!
    name.value = 'Harvest'
    name.dispatchEvent(new Event('input'))
    goal.value = ' The old farm of Ana '
    goal.dispatchEvent(new Event('input'))
    await nextTick()
    p.querySelector<HTMLButtonElement>('button[type="submit"]')!.click()
    await nextTick()

    expect(wrapper.emitted('submit')?.[0]?.[0]).toMatchObject({
      name: 'Harvest',
      destinations: { add: [{ name: 'The old farm of Ana' }] },
    })
  })

  it.each([
    ['Kyoto', {}, 'Kyoto', 'Japan'],
    ['zurich', {}, 'Zurich', 'Switzerland'],
    ['Alfama', {}, 'Alfama', 'Not on the map'],
    ['Kyot', {}, 'Kyot', 'Not on the map'],
    ['Kyoto', { isComposing: true }, undefined, undefined],
  ])('reads "Done" after "%s" with %o', async (text, key, name, words) => {
    await mountModal(true)
    const goal = panel()!.querySelector<HTMLInputElement>('input[type=search]')!
    goal.value = text
    goal.dispatchEvent(new Event('input'))
    await vi.waitFor(() =>
      expect(panel()!.querySelector('.paper-results')).not.toBeNull(),
    )
    goal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ...key }))
    await nextTick()
    const chosen = panel()!.querySelector('.goal-field__goals')
    expect(chosen?.querySelector('strong')?.textContent).toBe(name)
    expect(chosen?.querySelector('small')?.textContent).toBe(words)
  })

  it('Submit button is disabled when name is blank (cannot submit invalid)', async () => {
    await mountModal(true)
    const p = panel()!
    const submit = p.querySelector<HTMLButtonElement>('button[type="submit"]')!
    expect(submit.disabled).toBe(true)
  })

  it('does not submit when end_date is before start_date', async () => {
    const wrapper = await mountModal(true)
    const p = panel()!
    const inputs = p.querySelectorAll<HTMLInputElement>(NAME_AND_DATES)

    inputs[0].value = 'Trip'
    inputs[0].dispatchEvent(new Event('input'))
    inputs[1].value = '2026-12-20'
    inputs[1].dispatchEvent(new Event('input'))
    inputs[2].value = '2026-12-10'
    inputs[2].dispatchEvent(new Event('input'))
    await nextTick()

    const submit = p.querySelector<HTMLButtonElement>('button[type="submit"]')!
    // A button that is off could not say what is wrong.
    expect(submit.disabled).toBe(false)
    submit.click()
    await nextTick()
    expect(wrapper.emitted('submit')).toBeUndefined()
  })

  it('Scenario: Cancelling the modal creates nothing and emits close', async () => {
    const wrapper = await mountModal(true)
    const p = panel()!
    const cancel = p.querySelector<HTMLButtonElement>('button[type="button"]')!
    cancel.click()
    await nextTick()

    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(wrapper.emitted('submit')).toBeUndefined()
  })
})

describe('NewTripModal — edit mode', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  async function mountEditModal(
    initialValues: {
      name?: string
      start_date?: string
      end_date?: string
    } = {},
    more: { hasPlan?: boolean } = {},
  ) {
    const wrapper = mount(NewTripModal, {
      props: {
        open: true,
        mode: 'edit' as const,
        initialValues,
        ...more,
      },
      attachTo: document.body,
    })
    await nextTick()
    await nextTick()
    return wrapper
  }

  it('shows "Edit trip" title and "Save" button in edit mode', async () => {
    await mountEditModal({
      name: 'Japan',
      start_date: '2026-06-01',
      end_date: '2026-06-10',
    })
    const p = panel()!
    expect(p.textContent).toContain('Edit trip')
    expect(p.textContent).toContain('Save')
    expect(p.textContent).not.toContain('New trip')
    expect(p.textContent).not.toContain('Create trip')
  })

  it('pre-fills form fields from initialValues', async () => {
    await mountEditModal({
      name: 'Japan',
      start_date: '2026-06-01',
      end_date: '2026-06-10',
    })
    const p = panel()!
    const inputs = p.querySelectorAll<HTMLInputElement>(NAME_AND_DATES)

    expect(inputs[0].value).toBe('Japan')
    expect(inputs[1].value).toBe('2026-06-01')
    expect(inputs[2].value).toBe('2026-06-10')
  })

  // An earlier start makes a saved trip longer. It does not take the last day away.
  it.each([
    ['an earlier start', '2026-05-30', '2026-06-10'],
    ['a later start inside the trip', '2026-06-03', '2026-06-10'],
    ['a start after the end', '2026-07-01', '2026-07-10'],
  ])('gives a saved trip the right end after %s', async (_name, start, end) => {
    await mountEditModal({
      name: 'Japan',
      start_date: '2026-06-01',
      end_date: '2026-06-10',
    })
    const inputs = panel()!.querySelectorAll<HTMLInputElement>(NAME_AND_DATES)
    inputs[1].value = start
    inputs[1].dispatchEvent(new Event('input'))
    await nextTick()
    expect(inputs[2].value).toBe(end)
  })

  it('emits submit with edited values', async () => {
    const wrapper = await mountEditModal({
      name: 'Japan',
      start_date: '2026-06-01',
      end_date: '2026-06-10',
    })
    const p = panel()!
    const inputs = p.querySelectorAll<HTMLInputElement>(NAME_AND_DATES)

    inputs[0].value = 'Japan 2026 Updated'
    inputs[0].dispatchEvent(new Event('input'))
    await nextTick()

    const submit = p.querySelector<HTMLButtonElement>('button[type="submit"]')!
    expect(submit.disabled).toBe(false)
    submit.click()
    await nextTick()

    const emitted = wrapper.emitted('submit')
    expect(emitted).toHaveLength(1)
    expect(emitted?.[0]?.[0]).toEqual({
      name: 'Japan 2026 Updated',
      start_date: '2026-06-01',
      end_date: '2026-06-10',
    })
  })

  describe('a move of the whole trip', () => {
    const dates = {
      name: 'T',
      start_date: '2027-05-10',
      end_date: '2027-05-12',
    }

    async function mountAndSet(start: string, end: string, hasPlan = true) {
      const wrapper = await mountEditModal(dates, { hasPlan })
      const inputs =
        panel()!.querySelectorAll<HTMLInputElement>('input[type="text"]')
      for (const [index, value] of [start, end].entries()) {
        inputs[index + 1].value = value
        inputs[index + 1].dispatchEvent(new Event('input'))
        await nextTick()
      }
      return wrapper
    }
    const submitButton = () =>
      panel()!.querySelector<HTMLButtonElement>('button[type="submit"]')!
    const options = () =>
      panel()!.querySelectorAll<HTMLInputElement>('input[type="radio"]')

    it.each([
      [0, 'move', { move_by: 7 }],
      [1, 'stay', {}],
    ])('asks, and option %i means %s', async (index, _name, expected) => {
      const wrapper = await mountAndSet('2027-05-17', '2027-05-19')
      expect(panel()!.textContent).toContain('Your trip moves 7 days later.')
      submitButton().click()
      await nextTick()
      await nextTick()
      expect(wrapper.emitted('submit')).toBeUndefined()
      expect(panel()!.textContent).toContain(
        'Choose what happens with your stops.',
      )
      expect(document.activeElement).toBe(options()[0])

      options()[index].click()
      await nextTick()
      submitButton().click()
      await nextTick()
      expect(wrapper.emitted('submit')?.[0]?.[0]).toEqual({
        name: 'T',
        start_date: '2027-05-17',
        end_date: '2027-05-19',
        ...expected,
      })
    })

    it('asks again for another move, and forgets the hidden answer', async () => {
      const wrapper = await mountAndSet('2027-05-17', '2027-05-19')
      const setDates = async (start: string, end: string) => {
        const inputs =
          panel()!.querySelectorAll<HTMLInputElement>('input[type="text"]')
        for (const [index, value] of [start, end].entries()) {
          inputs[index + 1].value = value
          inputs[index + 1].dispatchEvent(new Event('input'))
        }
        await nextTick()
      }
      options()[0].click()
      await nextTick()
      await setDates('2027-05-10', '2027-05-12')
      expect(options()).toHaveLength(0)

      await setDates('2027-05-21', '2027-05-23')
      expect(panel()!.textContent).toContain('Your trip moves 11 days later.')
      expect([...options()].some((option) => option.checked)).toBe(false)
      submitButton().click()
      await nextTick()
      expect(wrapper.emitted('submit')).toBeUndefined()

      options()[0].click()
      await nextTick()
      submitButton().click()
      await nextTick()
      expect(wrapper.emitted('submit')?.[0]?.[0]).toMatchObject({ move_by: 11 })
    })

    it('asks again when only the end changes and the move stays', async () => {
      const wrapper = await mountAndSet('2027-05-20', '2027-05-27')
      options()[0].click()
      await nextTick()
      const end =
        panel()!.querySelectorAll<HTMLInputElement>('input[type="text"]')[2]
      end.value = '2027-05-28'
      end.dispatchEvent(new Event('input'))
      await nextTick()
      expect(panel()!.textContent).toContain('Your trip moves 10 days later.')
      expect([...options()].some((option) => option.checked)).toBe(false)
      submitButton().click()
      await nextTick()
      expect(wrapper.emitted('submit')).toBeUndefined()
    })

    it('asks when the new dates do not touch the old ones', async () => {
      const wrapper = await mountAndSet('2027-05-20', '2027-05-27')
      expect(panel()!.textContent).toContain('Your trip moves 10 days later.')
      options()[0].click()
      await nextTick()
      submitButton().click()
      await nextTick()
      expect(wrapper.emitted('submit')?.[0]?.[0]).toMatchObject({ move_by: 10 })
    })

    it('names one day and the other direction', async () => {
      await mountAndSet('2027-05-09', '2027-05-11')
      expect(panel()!.textContent).toContain('Your trip moves 1 day earlier.')
    })

    it.each([
      ['an earlier start', '2027-05-08', '2027-05-12', true],
      ['a later end', '2027-05-10', '2027-05-14', true],
      ['a trip without stops', '2027-05-17', '2027-05-19', false],
    ])('does not ask for %s', async (_name, start, end, hasPlan) => {
      await mountAndSet(start, end, hasPlan)
      expect(options()).toHaveLength(0)
      expect(submitButton().disabled).toBe(false)
    })
  })

  it('falls back to today/tomorrow when initialValues are empty', async () => {
    await mountEditModal({})
    const p = panel()!
    const inputs = p.querySelectorAll<HTMLInputElement>(NAME_AND_DATES)

    expect(inputs[1].value).toBe(todayISO())
    expect(inputs[2].value).toBe(tomorrowISO())
  })
})
