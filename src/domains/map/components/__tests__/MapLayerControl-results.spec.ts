/**
 * MapLayerControl — results list section tests.
 *
 * When the search returns results, the component renders a scrollable list
 * of result rows with name/category, a count footer, and emits
 * `select-result` on row click.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import MapLayerControl from '../MapLayerControl.vue'

// Mock composable to avoid document-level side effects
vi.mock('@/domains/map/composables/use-dismissible-overlay', () => ({
  useDismissibleOverlay: vi.fn(),
}))

const SESSION_KEY = 'trkip:map-layer-control:expanded'

const DEFAULT_PROPS = {
  poiEnabled: true,
  heatmapEnabled: false,
  heatmapMode: 'discovery' as const,
  streetLevelEnabled: false,
  searchQuery: '',
  selectedCategory: 'all',
  results: [] as readonly {
    id: string
    name: string
    category: string
    lat: number
    lng: number
    distance?: string
  }[],
  resultsLoading: false,
}

function mountControl(props: Record<string, unknown> = {}) {
  // Ensure the panel starts expanded so we can test the inner content
  window.sessionStorage.setItem(SESSION_KEY, '1')

  return mount(MapLayerControl, {
    props: { ...DEFAULT_PROPS, ...props },
  })
}

function makeResult(
  overrides: Partial<{
    id: string
    name: string
    category: string
    lat: number
    lng: number
    distance: string
  }> = {},
) {
  return {
    id: 'p1',
    name: 'Ramen Shop',
    category: 'Restaurant',
    lat: 35.68,
    lng: 139.76,
    ...overrides,
  }
}

describe('MapLayerControl – results list', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
  })

  afterEach(() => {
    window.sessionStorage.clear()
  })

  it('does not render results section when results is empty and not loading', () => {
    const wrapper = mountControl({ results: [], resultsLoading: false })

    // The "Results" header only renders when there are results or loading
    expect(wrapper.text()).not.toContain('Results')
  })

  it('renders results section when results array has items', () => {
    const wrapper = mountControl({
      results: [makeResult()],
    })

    const rows = wrapper.findAll('[data-testid="map-layer-control-result-row"]')
    expect(rows).toHaveLength(1)

    const rowText = rows[0].text()
    expect(rowText).toContain('Ramen Shop')
    expect(rowText).toContain('Restaurant')
  })

  it('shows Searching text when loading with no results', () => {
    const wrapper = mountControl({ resultsLoading: true, results: [] })

    expect(wrapper.text()).toContain('Searching…')
  })

  it('does not show a "0 places" count while loading with empty results', () => {
    const wrapper = mountControl({ resultsLoading: true, results: [] })

    expect(wrapper.text()).not.toContain('0 places')
    expect(wrapper.text()).not.toContain('0 place')
  })

  it('emits select-result with pin id on row click', async () => {
    const wrapper = mountControl({
      results: [makeResult({ id: 'p1' })],
    })

    const row = wrapper.find('[data-testid="map-layer-control-result-row"]')
    await row.trigger('click')

    expect(wrapper.emitted('select-result')).toEqual([['p1']])
  })

  it('shows place count', () => {
    const wrapper = mountControl({
      results: [
        makeResult({ id: 'p1', name: 'Place A' }),
        makeResult({ id: 'p2', name: 'Place B' }),
        makeResult({ id: 'p3', name: 'Place C' }),
      ],
    })

    expect(wrapper.text()).toContain('3 places')
  })

  it('shows singular "place" for one result', () => {
    const wrapper = mountControl({
      results: [makeResult()],
    })

    expect(wrapper.text()).toContain('1 place')
    expect(wrapper.text()).not.toContain('1 places')
  })

  it('renders distance when provided on the row', () => {
    const wrapper = mountControl({
      results: [
        makeResult({
          id: 'p1',
          name: 'Ramen Shop',
          category: 'Restaurant',
          distance: '1.2 km',
        }),
      ],
    })

    const row = wrapper.find('[data-testid="map-layer-control-result-row"]')
    expect(row.text()).toContain('1.2 km')
  })

  it('omits distance when not provided', () => {
    const wrapper = mountControl({
      results: [makeResult({ id: 'p1', name: 'Ramen Shop' })],
    })

    const row = wrapper.find('[data-testid="map-layer-control-result-row"]')
    expect(row.text()).not.toMatch(/\d+(\.\d+)?\s*km/)
  })

  it('falls back to "Place" when category is empty', () => {
    const wrapper = mountControl({
      results: [makeResult({ id: 'p1', name: 'Spot', category: '' })],
    })

    const row = wrapper.find('[data-testid="map-layer-control-result-row"]')
    expect(row.text()).toContain('Place')
  })

  it('renders empty-state message when search ran but returned no results', () => {
    const wrapper = mountControl({
      results: [],
      resultsLoading: false,
      hasSearched: true,
      lastSearchState: 'empty',
    })

    const empty = wrapper.find('[data-testid="map-layer-control-empty-state"]')
    expect(empty.exists()).toBe(true)
    expect(empty.text()).toContain('No places found')
  })

  it.each([
    ['error', 'The search did not work.'],
    ['offline', 'The search needs a signal.'],
    ['limited', 'Many searches in one minute. Wait a moment.'],
  ])(
    'explains the state "%s" and tries again on a tap',
    async (state, text) => {
      const wrapper = mountControl({
        results: [makeResult()],
        hasSearched: true,
        lastSearchState: state,
        searchQuery: 'ramen',
      })

      expect(wrapper.get('[role=alert]').text()).toBe(text)
      expect(wrapper.text()).not.toMatch(/No places found|Ramen Shop/)
      const again = wrapper
        .findAll('button')
        .find((button) => button.text() === 'Try again')
      await again?.trigger('click')
      expect(wrapper.emitted('search')).toMatchObject([
        [{ query: 'ramen', category: 'all' }],
      ])
    },
  )

  it('does not render empty-state when search has not run yet', () => {
    const wrapper = mountControl({
      results: [],
      resultsLoading: false,
      hasSearched: false,
      lastSearchState: 'idle',
    })

    expect(
      wrapper.find('[data-testid="map-layer-control-empty-state"]').exists(),
    ).toBe(false)
  })
})
