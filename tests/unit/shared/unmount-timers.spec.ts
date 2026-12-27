import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PasteTab from '@/domains/trip-data/components/PasteTab.vue'
import FormBuilderTab from '@/domains/trip-data/components/FormBuilderTab.vue'
import DateField from '@/shared/ui/DateField.vue'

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

  it('FormBuilderTab clears its preview timer', async () => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
    const wrapper = mount(FormBuilderTab, { shallow: true })
    wrapper
      .findComponent({ name: 'FormWizardTrip' })
      .vm.$emit('update', { name: 'Portugal' })
    await wrapper.vm.$nextTick()
    expect(vi.getTimerCount()).toBe(1)
    wrapper.unmount()

    expect(vi.getTimerCount()).toBe(0)
  })

  it('DateField clears its hint timer', async () => {
    vi.useFakeTimers()
    const wrapper = mount(DateField, { props: { modelValue: '2026-04-01' } })
    const input = wrapper.find('input')
    await input.setValue('not a date')
    await input.trigger('keydown', { key: 'Enter' })
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    wrapper.unmount()

    expect(vi.getTimerCount()).toBe(0)
  })
})
