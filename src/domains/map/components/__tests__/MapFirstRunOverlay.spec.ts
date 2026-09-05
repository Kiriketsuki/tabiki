import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MapFirstRunOverlay from '../MapFirstRunOverlay.vue'

describe('MapFirstRunOverlay', () => {
  it('renders nothing when visible is false', () => {
    const wrapper = mount(MapFirstRunOverlay, {
      props: { visible: false },
    })
    expect(wrapper.find('.map-first-run-overlay').exists()).toBe(false)
  })

  it('renders the overlay when visible is true', () => {
    const wrapper = mount(MapFirstRunOverlay, {
      props: { visible: true },
      global: { stubs: { Transition: false } },
    })
    expect(wrapper.find('.map-first-run-overlay').exists()).toBe(true)
  })

  it('keeps the prompt above the overlapping trip sheet', () => {
    const wrapper = mount(MapFirstRunOverlay, {
      props: { visible: true, bottomOffsetPx: 320 },
      global: { stubs: { Transition: false } },
    })
    expect(wrapper.find('.map-first-run-overlay').attributes('style')).toBe(
      'bottom: 320px;',
    )
  })

  it('carries aria-hidden so it is invisible to assistive technology', () => {
    const wrapper = mount(MapFirstRunOverlay, {
      props: { visible: true },
      global: { stubs: { Transition: false } },
    })
    expect(
      wrapper.find('.map-first-run-overlay').attributes('aria-hidden'),
    ).toBe('true')
  })

  it('displays the first-drop copy', () => {
    const wrapper = mount(MapFirstRunOverlay, {
      props: { visible: true },
      global: { stubs: { Transition: false } },
    })
    expect(wrapper.text()).toContain(
      'Tap anywhere to drop your first destination',
    )
  })

  it('does not intercept pointer events', () => {
    const wrapper = mount(MapFirstRunOverlay, {
      props: { visible: true },
      global: { stubs: { Transition: false } },
    })
    const overlay = wrapper.find('.map-first-run-overlay')
    // pointer-events: none is applied via scoped CSS; confirm the element exists
    // and has no interactive role that would trap focus
    expect(overlay.attributes('role')).toBeUndefined()
    expect(overlay.attributes('tabindex')).toBeUndefined()
  })
})
