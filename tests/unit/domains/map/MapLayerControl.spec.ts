import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MapLayerControl from '@/domains/map/components/MapLayerControl.vue'

describe('MapLayerControl', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
  })
  it('leaves the focus on a tab that closed a place card', async () => {
    const bookings = document.createElement('button')
    document.body.append(bookings)
    const view = mount(MapLayerControl, {
      attachTo: document.body,
      props: {
        poiEnabled: true,
        heatmapEnabled: false,
        heatmapMode: 'discovery',
        streetLevelEnabled: false,
        searchQuery: '',
        selectedCategory: 'all',
        results: [
          {
            id: 'port',
            name: 'Lisbon',
            category: 'City',
            lat: 38.7,
            lng: -9.1,
          },
        ],
      },
    })
    try {
      await view.get('[data-testid="map-layer-control-pill"]').trigger('click')
      await view.get('[data-place-id="port"]').trigger('click')
      await view.setProps({ suspended: true })
      bookings.focus()
      await view.setProps({ suspended: false })
      await nextTick()
      expect(document.activeElement).toBe(bookings)
    } finally {
      view.unmount()
      bookings.remove()
    }
  })
  it('says the count once and leaves the previous answer out of the next search', async () => {
    const view = mount(MapLayerControl, {
      props: {
        poiEnabled: true,
        heatmapEnabled: false,
        heatmapMode: 'discovery',
        streetLevelEnabled: false,
        searchQuery: '',
        selectedCategory: 'all',
      },
    })
    await view.get('[data-testid="map-layer-control-pill"]').trigger('click')
    const line = view.get('[role=status]')
    expect(line.text()).toBe('')
    await view.setProps({
      results: [
        { id: 'place', name: 'Lisbon', category: 'City', lat: 38.7, lng: -9.1 },
      ],
      lastSearchState: 'results',
      hasSearched: true,
    })
    expect(line.text()).toBe('1 place')
    expect(line.find('button').exists()).toBe(false)
    await view.setProps({ resultsLoading: true })
    expect(line.text()).toBe('Searching…')
    expect(view.text()).not.toContain('Lisbon')
    await view.setProps({
      resultsLoading: false,
      results: [],
      lastSearchState: 'empty',
    })
    expect(line.text()).toBe('No places found.')
    expect(view.get('[role=status]').element).toBe(line.element)
    view.unmount()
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
