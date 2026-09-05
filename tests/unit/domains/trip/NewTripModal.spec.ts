import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import NewTripModal from '@/domains/trip/components/NewTripModal.vue'

vi.mock('@/shared/ui/DateField.vue', () => ({
  default: {
    props: ['modelValue', 'min', 'required'],
    emits: ['update:modelValue'],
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

function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

function tomorrowISO(): string {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return d.toISOString().slice(0, 10)
}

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

    const inputs = p.querySelectorAll<HTMLInputElement>('input')
    expect(inputs).toHaveLength(3)
    expect(inputs[0].getAttribute('type')).toBe('text')
    expect(inputs[1].getAttribute('type')).toBe('text')
    expect(inputs[2].getAttribute('type')).toBe('text')

    // Defaults: today → tomorrow
    expect(inputs[1].value).toBe(todayISO())
    expect(inputs[2].value).toBe(tomorrowISO())

    // Title copy
    expect(p.textContent).toContain('New trip')
  })

  it('Scenario: Submitting the new trip modal emits (name, start_date, end_date) trimmed', async () => {
    const wrapper = await mountModal(true)
    const p = panel()!
    const inputs = p.querySelectorAll<HTMLInputElement>('input')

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

  it('Submit button is disabled when name is blank (cannot submit invalid)', async () => {
    await mountModal(true)
    const p = panel()!
    const submit = p.querySelector<HTMLButtonElement>('button[type="submit"]')!
    expect(submit.disabled).toBe(true)
  })

  it('Submit button is disabled when end_date is before start_date', async () => {
    await mountModal(true)
    const p = panel()!
    const inputs = p.querySelectorAll<HTMLInputElement>('input')

    inputs[0].value = 'Trip'
    inputs[0].dispatchEvent(new Event('input'))
    inputs[1].value = '2026-12-20'
    inputs[1].dispatchEvent(new Event('input'))
    inputs[2].value = '2026-12-10'
    inputs[2].dispatchEvent(new Event('input'))
    await nextTick()

    const submit = p.querySelector<HTMLButtonElement>('button[type="submit"]')!
    expect(submit.disabled).toBe(true)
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
  ) {
    const wrapper = mount(NewTripModal, {
      props: {
        open: true,
        mode: 'edit' as const,
        initialValues,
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
    const inputs = p.querySelectorAll<HTMLInputElement>('input')

    expect(inputs[0].value).toBe('Japan')
    expect(inputs[1].value).toBe('2026-06-01')
    expect(inputs[2].value).toBe('2026-06-10')
  })

  it('emits submit with edited values', async () => {
    const wrapper = await mountEditModal({
      name: 'Japan',
      start_date: '2026-06-01',
      end_date: '2026-06-10',
    })
    const p = panel()!
    const inputs = p.querySelectorAll<HTMLInputElement>('input')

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

  it('falls back to today/tomorrow when initialValues are empty', async () => {
    await mountEditModal({})
    const p = panel()!
    const inputs = p.querySelectorAll<HTMLInputElement>('input')

    expect(inputs[1].value).toBe(todayISO())
    expect(inputs[2].value).toBe(tomorrowISO())
  })
})
