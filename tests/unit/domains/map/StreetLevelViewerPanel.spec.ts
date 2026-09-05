import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import StreetLevelViewerPanel from '@/domains/map/components/StreetLevelViewerPanel.vue'
import type { StreetLevelSelection } from '@/domains/map/composables/use-streetlevel-layer'

const selection: StreetLevelSelection = {
  source: 'mapillary',
  clicked_at: '2026-04-09T00:00:00.000Z',
  point: {
    id: 'image-1',
    image_key: 'image-1',
    lat: 35.6895,
    lng: 139.6917,
    captured_at: '2026-04-08T15:12:30.000Z',
    thumbnail_url: 'https://example.test/thumb.jpg',
    viewer_url: 'https://www.mapillary.com/app/?pKey=image-1',
    sequence_id: 'seq-1',
  },
}

describe('StreetLevelViewerPanel', () => {
  it('renders selection details and emits open actions', async () => {
    const wrapper = mount(StreetLevelViewerPanel, {
      props: {
        visible: true,
        selection,
        status: 'ready',
        online: true,
      },
    })

    expect(wrapper.text()).toContain('Street level')
    expect(wrapper.text()).toContain('Coverage ready')
    expect(wrapper.text()).toContain('35.68950, 139.69170')
    expect(wrapper.text()).toContain('seq-1')

    await wrapper.get('[data-testid="street-level-open-web"]').trigger('click')
    await wrapper
      .get('button[aria-label="Close street-level panel"]')
      .trigger('click')

    expect(wrapper.emitted('open-web')).toEqual([
      ['https://www.mapillary.com/app/?pKey=image-1'],
    ])
    expect(wrapper.emitted('close')).toEqual([[]])
  })

  it('shows a fallback prompt and error state when nothing is selected', () => {
    const wrapper = mount(StreetLevelViewerPanel, {
      props: {
        visible: true,
        selection: null,
        status: 'error',
        online: false,
        error: 'Street-level imagery unavailable',
      },
    })

    expect(wrapper.text()).toContain('Offline')
    expect(wrapper.text()).toContain('Street-level imagery unavailable')
  })
})
