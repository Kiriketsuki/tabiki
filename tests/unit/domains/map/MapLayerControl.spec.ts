import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import MapLayerControl from '@/domains/map/components/MapLayerControl.vue'

describe('MapLayerControl', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
  })
  it('emits updates for search, categories, and layer toggles', async () => {
    const wrapper = mount(MapLayerControl, {
      props: {
        poiEnabled: false,
        heatmapEnabled: true,
        heatmapMode: 'discovery',
        streetLevelEnabled: false,
        searchQuery: '',
        selectedCategory: 'all',
      },
    })

    await wrapper.get('[data-testid="map-layer-control-pill"]').trigger('click')
    await wrapper
      .get('[data-testid="map-layer-control-search"]')
      .setValue('Senso')
    await wrapper
      .get('[data-testid="map-layer-control-category"]')
      .setValue('food')
    await wrapper
      .get('[data-testid="map-layer-control-poi-toggle"]')
      .trigger('click')
    await wrapper
      .get('[data-testid="map-layer-control-heatmap-toggle"]')
      .trigger('click')
    await wrapper
      .get('[data-testid="map-layer-control-heatmap-coverage"]')
      .trigger('click')
    await wrapper
      .get('[data-testid="map-layer-control-street-toggle"]')
      .trigger('click')

    expect(wrapper.emitted('update:searchQuery')).toEqual([['Senso']])
    expect(wrapper.emitted('update:selectedCategory')).toEqual([['food']])
    expect(wrapper.emitted('update:poiEnabled')).toEqual([[true]])
    expect(wrapper.emitted('toggle-poi')).toEqual([[true]])
    expect(wrapper.emitted('update:heatmapEnabled')).toEqual([[false]])
    expect(wrapper.emitted('toggle-heatmap')).toEqual([[false]])
    expect(wrapper.emitted('update:heatmapMode')).toEqual([['coverage']])
    expect(wrapper.emitted('update:streetLevelEnabled')).toEqual([[true]])
    expect(wrapper.emitted('toggle-street-level')).toEqual([[true]])
  })

  it('emits a trimmed POI search payload and clear actions', async () => {
    const wrapper = mount(MapLayerControl, {
      props: {
        poiEnabled: true,
        heatmapEnabled: false,
        heatmapMode: 'discovery',
        streetLevelEnabled: true,
        searchQuery: '  ramen ',
        selectedCategory: 'food',
      },
    })

    await wrapper.get('[data-testid="map-layer-control-pill"]').trigger('click')
    await wrapper.get('form').trigger('submit')
    await wrapper
      .get('[data-testid="map-layer-control-clear"]')
      .trigger('click')

    expect(wrapper.emitted('search')).toEqual([
      [
        {
          query: 'ramen',
          category: 'food',
          layers: {
            poi: true,
            heatmap: false,
            streetLevel: true,
          },
        },
      ],
    ])
    expect(wrapper.emitted('update:searchQuery')).toEqual([['']])
    expect(wrapper.emitted('clear')).toEqual([[]])
  })
})
