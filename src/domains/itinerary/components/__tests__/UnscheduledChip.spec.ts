import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import UnscheduledChip from '../UnscheduledChip.vue'

describe('UnscheduledChip', () => {
  it('renders nothing when count is 0', () => {
    const wrapper = mount(UnscheduledChip, {
      props: { count: 0 },
    })
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('renders the chip when count is positive', () => {
    const wrapper = mount(UnscheduledChip, {
      props: { count: 3 },
    })
    expect(wrapper.find('button').exists()).toBe(true)
  })

  it('displays the count in the label', () => {
    const wrapper = mount(UnscheduledChip, {
      props: { count: 5 },
    })
    expect(wrapper.text()).toContain('5 without a day')
    expect(wrapper.get('button').attributes('aria-label')).toContain(
      wrapper.text(),
    )
  })

  it('emits click when the button is clicked', async () => {
    const wrapper = mount(UnscheduledChip, {
      props: { count: 2 },
    })
    await wrapper.find('button').trigger('click')
    expect(wrapper.emitted('click')).toHaveLength(1)
  })

  it('uses singular aria-label for 1 unscheduled place', () => {
    const wrapper = mount(UnscheduledChip, {
      props: { count: 1 },
    })
    const btn = wrapper.find('button')
    expect(btn.attributes('aria-label')).toContain('place')
    expect(btn.attributes('aria-label')).not.toContain('places')
  })

  it('uses plural aria-label for multiple unscheduled places', () => {
    const wrapper = mount(UnscheduledChip, {
      props: { count: 4 },
    })
    const btn = wrapper.find('button')
    expect(btn.attributes('aria-label')).toContain('places')
  })
})
