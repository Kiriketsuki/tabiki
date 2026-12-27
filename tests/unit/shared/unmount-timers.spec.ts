import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import PasteTab from '@/domains/trip-data/components/PasteTab.vue'

describe('timers after the view closes', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('PasteTab clears its debounce timer', async () => {
    vi.useFakeTimers()
    const wrapper = mount(PasteTab)
    await wrapper.find('textarea').setValue('day one')
    expect(vi.getTimerCount()).toBe(1)
    wrapper.unmount()

    expect(vi.getTimerCount()).toBe(0)
  })
})
