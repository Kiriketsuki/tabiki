import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import InputStep from '@/domains/trip-data/components/InputStep.vue'
import { TripSize } from '@/lib/trkip-format/trip-size'

const tooLarge =
  'This trip is too large for Tabiki. Its trip files have more than 20 MB.'

it('counts the larger ZIP size and the UTF-8 bytes of pasted text', () => {
  for (const [size, originalSize] of [
    [1, 19_999_998],
    [19_999_998, 1],
  ]) {
    const total = new TripSize()
    total.add(size, originalSize)
    total.addText('é')
    expect(() => total.add(1)).toThrow(tooLarge)
  }
})

it('clears old text on a new paste and lets the person try again', async () => {
  vi.useFakeTimers()
  const wrapper = mount(InputStep, { props: { way: 'paste' } })
  const area = wrapper.get('textarea')
  const next = () => wrapper.get('button.paper-button')
  const size = vi.spyOn(Blob.prototype, 'size', 'get')
  try {
    await area.setValue('first')
    await vi.advanceTimersByTimeAsync(300)
    expect(next().attributes('disabled')).toBeUndefined()
    size.mockReturnValue(20_000_001)
    await area.setValue('second')
    expect(next().attributes('disabled')).toBeDefined()
    await vi.advanceTimersByTimeAsync(300)
    expect(wrapper.get('[role="alert"]').text()).toBe(tooLarge)
    expect(next().attributes('disabled')).toBeDefined()
    size.mockReturnValue(5)
    await area.setValue('third')
    await vi.advanceTimersByTimeAsync(300)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    await next().trigger('click')
    expect(wrapper.emitted('submit')).toEqual([
      [new Map([['input.trkip', 'third']])],
    ])
  } finally {
    size.mockRestore()
    wrapper.unmount()
    vi.useRealTimers()
  }
})
