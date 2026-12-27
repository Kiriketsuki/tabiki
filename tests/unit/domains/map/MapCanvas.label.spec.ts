import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import MapCanvas from '@/domains/map/components/MapCanvas.vue'

describe('MapCanvas', () => {
  // A name on a plain block is a serious fault for a screen reader.
  it('gives the named map box a role', () => {
    const wrapper = mount(MapCanvas, {
      props: { ariaLabel: 'Map of the trip' },
      global: { plugins: [createPinia()] },
    })

    const box = wrapper.get('[data-map-canvas]')
    expect(box.attributes('aria-label')).toBe('Map of the trip')
    // A group and not a region: the trips page has a region with a similar name.
    expect(box.attributes('role')).toBe('group')
  })
})
