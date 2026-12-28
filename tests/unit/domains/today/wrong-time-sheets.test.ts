// A tap on a button does not take the focus from a field in every browser, so
// no change event comes before the form sends itself.
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DetailsSheet from '@/domains/today/components/DetailsSheet.vue'
import TestDaySheet from '@/domains/today/components/TestDaySheet.vue'

vi.mock('@/domains/today/quick-change-plan', () => ({
  detailsChange: (
    _trip: unknown,
    _id: string,
    typed: { time: string; place: string },
  ) => (typed.time || typed.place ? typed : undefined),
}))

// The window of a sheet watches its size, and jsdom has no observer for that.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)

afterEach(() => {
  document.body.innerHTML = ''
})

const find = <T extends Element>(selector: string) =>
  document.body.querySelector<T>(selector)!
const typeOnly = async (selector: string, text: string) => {
  const input = find<HTMLInputElement>(selector)
  input.value = text
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}
const tapSubmit = async () => {
  find<HTMLButtonElement>('button[type="submit"]').click()
  await flushPromises()
}

describe('a wrong time and a tap on the main button at once', () => {
  it('does not start a test day', async () => {
    const wrapper = mount(TestDaySheet, {
      attachTo: document.body,
      props: {
        busy: false,
        trips: [
          {
            id: 'portugal-sample',
            name: 'Portugal Sample',
            start_date: '2027-05-10',
            end_date: '2027-05-16',
          } as never,
        ],
      },
    })
    await flushPromises()

    await typeOnly('#test-time', '25:00')
    await tapSubmit()

    expect(wrapper.emitted('start')).toBeUndefined()
    expect(document.body.textContent).toContain('Write it like 23:50.')

    await typeOnly('#test-time', '10:30')
    await tapSubmit()
    expect(wrapper.emitted('start')).toEqual([
      ['portugal-sample', '2027-05-10', '10:30'],
    ])
    wrapper.unmount()
  })

  it('does not save the time of a stop on Today', async () => {
    const wrapper = mount(DetailsSheet, {
      attachTo: document.body,
      props: {
        busy: false,
        trip: {} as never,
        stop: {
          id: 'metro-to-hotel',
          name: 'Metro to the hotel',
          start: '',
          place: { saved: false },
        } as never,
      },
    })
    await flushPromises()

    // A place makes Save active, so the wrong time is the only thing in the way.
    await typeOnly('#today-place', 'Made-up square')
    await typeOnly('#today-time', '25:00')
    await tapSubmit()

    expect(wrapper.emitted('save')).toBeUndefined()
    expect(document.body.textContent).toContain('Write it like 23:50.')
    wrapper.unmount()
  })
})
