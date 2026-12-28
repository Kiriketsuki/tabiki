/**
 * Regression tests for M3 — sheet detent viewport jump
 *
 * Root cause: TripMapSurface had no knowledge of the bottom sheet height, so
 * MapLibre's visual centre was computed from the full canvas (including the
 * area hidden behind the sheet). When the sheet changed detent, operations
 * like fitBounds and easeTo would pan to a point partially hidden by the sheet.
 *
 * Fix: TripDetailView passes `sheetHeightPx` as a prop. TripMapSurface gives it
 * to MapCanvas, and the map store sets the padding together with the fit. The
 * tests of the padding are in tests/unit/domains/map/use-map-core.test.ts.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { ref } from 'vue'
import TripMapSurface from '../TripMapSurface.vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'

// ── External lib mocks ─────────────────────────────────────────────────────

vi.mock('maplibre-gl', () => {
  class Marker {
    setLngLat() {
      return this
    }
    addTo() {
      return this
    }
    remove() {
      return this
    }
  }
  return { Marker, default: { Marker } }
})

// ── Component mocks ────────────────────────────────────────────────────────

vi.mock('@/domains/map/components/MapCanvas.vue', () => ({
  default: {
    name: 'MapCanvas',
    props: ['tripKey', 'fitCoordinates', 'ariaLabel', 'bottomInsetPx'],
    emits: ['ready', 'error'],
    template: '<div data-testid="map-canvas" />',
  },
}))

vi.mock('@/domains/map/components/MapLayerControl.vue', () => ({
  default: {
    name: 'MapLayerControl',
    props: [
      'poiEnabled',
      'heatmapEnabled',
      'heatmapMode',
      'streetLevelEnabled',
      'searchQuery',
      'selectedCategory',
      'disabled',
    ],
    emits: [
      'update:poi-enabled',
      'update:heatmap-enabled',
      'update:heatmap-mode',
      'update:street-level-enabled',
      'update:search-query',
      'update:selected-category',
      'search',
      'clear',
      'select-result',
      'zoom-in',
      'zoom-out',
    ],
    template: '<div data-testid="map-layer-control" />',
  },
}))

vi.mock('@/domains/map/components/CompassRosette.vue', () => ({
  default: {
    name: 'CompassRosette',
    props: ['map'],
    template: '<div data-testid="compass-rosette" />',
  },
}))

vi.mock('@/domains/map/components/PinBottomSheet.vue', () => ({
  default: {
    name: 'PinBottomSheet',
    props: [
      'visible',
      'item',
      'day',
      'pinView',
      'days',
      'activeDayId',
      'isOnline',
      'promoting',
      'problem',
    ],
    emits: ['close', 'add-to-day'],
    template: '<div />',
  },
}))

vi.mock('@/domains/map/components/StreetLevelViewerPanel.vue', () => ({
  default: {
    name: 'StreetLevelViewerPanel',
    props: ['visible', 'selection', 'status', 'online', 'error'],
    emits: ['close', 'open-web'],
    template: '<div />',
  },
}))

// ── Store / composable mocks ───────────────────────────────────────────────

vi.mock('@/domains/route/stores/route-layer-store', () => ({
  useRouteLayerStore: () => ({ routes: [], gaps: [] }),
}))

vi.mock('@/domains/trip/stores/trip-context-store', () => ({
  useTripContextStore: () => ({
    trip: null,
    days: [],
    items: [],
    destinations: [],
    isLoaded: false,
    refresh: vi.fn(),
  }),
}))

vi.mock('@/domains/map/stores/use-map-core', () => ({
  useMapCoreStore: () => ({
    isOnline: true,
    styleUrl: 'https://example.com/style.json',
    defaults: { center: [0, 0] as [number, number], zoom: 1 },
    map: null,
    booting: false,
    error: null,
    attachMap: vi.fn(),
    detachMap: vi.fn(),
    setActiveTripKey: vi.fn(),
    setBooting: vi.fn(),
    setError: vi.fn(),
    fitToCoordinates: vi.fn(),
    handleMoveEnd: vi.fn(),
    setInsets: vi.fn(),
    hasSavedViewport: vi.fn().mockReturnValue(false),
    startConnectivity: vi.fn(),
    stopConnectivity: vi.fn(),
  }),
}))

const pinState = vi.hoisted(() => ({
  poiPins: [] as unknown[],
  hasSearched: false,
  lastSearchState: 'idle' as 'idle' | 'loading' | 'results' | 'empty' | 'error',
  offlineFallbackUsed: false,
  promote: vi.fn(),
}))

vi.mock('@/domains/map/stores/use-pin-store', () => ({
  usePinStore: () => ({
    get poiPins() {
      return pinState.poiPins
    },
    searching: false,
    promoting: false,
    error: null,
    get offlineFallbackUsed() {
      return pinState.offlineFallbackUsed
    },
    get hasSearched() {
      return pinState.hasSearched
    },
    get lastSearchState() {
      return pinState.lastSearchState
    },
    getPin: (id: string) => ({ id, location: { lat: 1, lng: 1 } }),
    getPinView: (id: string) => ({ pin: { id, trip_id: 'trip' } }),
    loadPins: vi.fn().mockResolvedValue(undefined),
    searchPois: vi.fn().mockResolvedValue(undefined),
    promotePoiToItinerary: pinState.promote,
    clearPoiSearch: vi.fn().mockResolvedValue(undefined),
  }),
}))

vi.mock('@/domains/map/composables/use-heatmap-layer', () => ({
  useHeatmapLayer: () => ({
    error: ref(null),
    status: ref('idle'),
    summary: ref(null),
  }),
}))

const layers = vi.hoisted(() => ({
  selectItem: (_: unknown) => {},
  clickRoute: (_: unknown) => {},
}))

vi.mock('@/domains/map/composables/use-marker-layer', () => ({
  useMarkerLayer: (options: { onSelect: (_: unknown) => void }) => {
    layers.selectItem = options.onSelect
    return { markerCollection: ref({ features: [] }) }
  },
}))

vi.mock('@/domains/map/composables/use-poi-layer', () => ({
  usePoiLayer: vi.fn(),
}))

vi.mock('@/domains/map/composables/use-streetlevel-layer', () => ({
  useStreetLevelLayer: () => ({
    status: ref('idle'),
    error: ref(null),
    loading: ref(false),
    points: ref([]),
  }),
}))

vi.mock('@/domains/map/composables/use-route-layer', () => ({
  useRouteLayer: (options: { onRouteClick: (_: unknown) => void }) => {
    layers.clickRoute = options.onRouteClick
    return { dataset: ref({ links: [], tooltipByRouteId: new Map() }) }
  },
}))

vi.mock('@/domains/trip/repositories/TripRepository', () => ({
  TripRepository: vi.fn().mockImplementation(() => ({
    findWithEverything: vi.fn().mockResolvedValue(null),
  })),
}))

// ── Helpers ────────────────────────────────────────────────────────────────

function makeMockMap() {
  const canvas = { style: { cursor: '' } }
  return {
    setPadding: vi.fn(),
    setCenter: vi.fn(),
    setZoom: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    project: vi.fn().mockReturnValue({ x: 0, y: 0 }),
    panBy: vi.fn(),
    getLayer: vi.fn(),
    queryRenderedFeatures: vi.fn().mockReturnValue([]),
    getCanvas: vi.fn().mockReturnValue(canvas),
    getCenter: vi.fn().mockReturnValue({ lat: 0, lng: 0 }),
    getZoom: vi.fn().mockReturnValue(12),
    getMaxZoom: vi.fn().mockReturnValue(22),
    getBounds: vi.fn().mockReturnValue({
      getWest: vi.fn().mockReturnValue(-180),
      getSouth: vi.fn().mockReturnValue(-90),
      getEast: vi.fn().mockReturnValue(180),
      getNorth: vi.fn().mockReturnValue(90),
    }),
  }
}

// ── Suite ──────────────────────────────────────────────────────────────────

describe('TripMapSurface — M3 sheet padding', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    pinState.poiPins = []
    pinState.hasSearched = false
    pinState.lastSearchState = 'idle'
    pinState.offlineFallbackUsed = false
  })

  it('gives each new sheet height to the map and does not move the map itself', async () => {
    const mockMap = makeMockMap()

    const wrapper = mount(TripMapSurface, {
      props: { sheetHeightPx: 168 },
      global: {
        provide: { [DB_KEY as symbol]: null },
      },
    })

    // Simulate MapCanvas emitting 'ready' with the mock map instance
    const mapCanvas = wrapper.findComponent({ name: 'MapCanvas' })
    await mapCanvas.vm.$emit('ready', mockMap)
    await wrapper.vm.$nextTick()

    expect(mapCanvas.props('bottomInsetPx')).toBe(168)

    // Simulate a sheet detent change (peek → half)
    await (
      wrapper.setProps as (props: Record<string, unknown>) => Promise<void>
    )({ sheetHeightPx: 400 })
    await wrapper.vm.$nextTick()

    expect(mapCanvas.props('bottomInsetPx')).toBe(400)
    expect(mockMap.setPadding).not.toHaveBeenCalled()
  })

  it('gives the tools, the messages and the margin their places on the page', async () => {
    pinState.hasSearched = true
    pinState.lastSearchState = 'results'
    const [tools, messages, margin] = ['tools', 'messages', 'margin'].map(() =>
      document.createElement('div'),
    )
    const wrapper = mount(TripMapSurface, {
      props: {
        sheetHeightPx: 168,
        toolsTarget: tools,
        messagesTarget: messages,
        marginTarget: margin,
      },
      global: { provide: { [DB_KEY as symbol]: null } },
    })
    await wrapper.vm.$nextTick()

    expect(
      tools.querySelector('[data-testid="map-layer-control"]'),
    ).toBeTruthy()
    expect(messages.textContent).toContain('0 places')
    expect(margin.querySelector('[data-testid="compass-rosette"]')).toBeTruthy()
    expect(wrapper.find('[data-testid="map-canvas"]').exists()).toBe(true)
  })

  it('does NOT call map.setCenter or map.setZoom on a detent change', async () => {
    const mockMap = makeMockMap()

    const wrapper = mount(TripMapSurface, {
      props: { sheetHeightPx: 168 },
      global: {
        provide: { [DB_KEY as symbol]: null },
      },
    })

    const mapCanvas = wrapper.findComponent({ name: 'MapCanvas' })
    await mapCanvas.vm.$emit('ready', mockMap)
    await wrapper.vm.$nextTick()

    mockMap.setCenter.mockClear()
    mockMap.setZoom.mockClear()

    await (
      wrapper.setProps as (props: Record<string, unknown>) => Promise<void>
    )({ sheetHeightPx: 600 })
    await wrapper.vm.$nextTick()

    expect(mockMap.setCenter).not.toHaveBeenCalled()
    expect(mockMap.setZoom).not.toHaveBeenCalled()
  })

  it('gives the first sheet height to the map before the map is ready', () => {
    const wrapper = mount(TripMapSurface, {
      props: { sheetHeightPx: 300 },
      global: {
        provide: { [DB_KEY as symbol]: null },
      },
    })

    const mapCanvas = wrapper.findComponent({ name: 'MapCanvas' })
    expect(mapCanvas.props('bottomInsetPx')).toBe(300)
  })

  it('registers map.on(click) on activate and removes the same handler on deactivate without a click', async () => {
    const mockMap = makeMockMap()

    const wrapper = mount(TripMapSurface, {
      props: { sheetHeightPx: 0, pinDropActive: false },
      global: {
        provide: { [DB_KEY as symbol]: null },
      },
    })

    const mapCanvas = wrapper.findComponent({ name: 'MapCanvas' })
    await mapCanvas.vm.$emit('ready', mockMap)
    await wrapper.vm.$nextTick()

    mockMap.on.mockClear()
    mockMap.off.mockClear()

    await (
      wrapper.setProps as (props: Record<string, unknown>) => Promise<void>
    )({
      pinDropActive: true,
    })
    await wrapper.vm.$nextTick()

    await (
      wrapper.setProps as (props: Record<string, unknown>) => Promise<void>
    )({
      pinDropActive: false,
    })
    await wrapper.vm.$nextTick()

    const registeredHandler = mockMap.on.mock.calls.find(
      (call) => call[0] === 'click',
    )?.[1]
    const deregisteredHandler = mockMap.off.mock.calls.find(
      (call) => call[0] === 'click',
    )?.[1]

    expect(mockMap.on).toHaveBeenCalledWith('click', expect.any(Function))
    expect(mockMap.off).toHaveBeenCalledWith('click', expect.any(Function))
    expect(registeredHandler).toBeDefined()
    expect(registeredHandler).toBe(deregisteredHandler)
  })

  it('renders the POI discovery banner with the results copy when lastSearchState is "results"', async () => {
    pinState.hasSearched = true
    pinState.lastSearchState = 'results'

    const wrapper = mount(TripMapSurface, {
      props: { sheetHeightPx: 0 },
      global: {
        provide: { [DB_KEY as symbol]: null },
      },
    })
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('0 places.')
    expect(wrapper.text()).not.toContain('Places')
  })

  it('shows the spec-mandated error copy when lastSearchState is "error"', async () => {
    pinState.hasSearched = true
    pinState.lastSearchState = 'error'

    const wrapper = mount(TripMapSurface, {
      props: { sheetHeightPx: 0 },
      global: {
        provide: { [DB_KEY as symbol]: null },
      },
    })
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('The search did not work. Try again.')
  })
})

describe('TripMapSurface — one map card at a time', () => {
  const ITEM = { item: { id: 'item-1', name: 'Museum' }, day: null }
  const ROUTE = { mode: 'walk', distance_m: 900, duration_s: 600 }

  async function mountWithMap() {
    setActivePinia(createPinia())
    const map = makeMockMap()
    const wrapper = mount(TripMapSurface, {
      props: { sheetHeightPx: 300 },
      global: { provide: { [DB_KEY as symbol]: null } },
    })
    await wrapper.findComponent({ name: 'MapCanvas' }).vm.$emit('ready', map)
    await wrapper.vm.$nextTick()
    const onTap = map.on.mock.calls.find(([name]) => name === 'click')![1]
    const tapMap = () =>
      onTap({ point: { x: 0, y: 0 }, lngLat: { lng: 1, lat: 1 } })
    const isPlaceOpen = () =>
      wrapper.findComponent({ name: 'PinBottomSheet' }).props('visible')
    const isRouteOpen = () =>
      wrapper.find('[data-testid="route-card"]').exists()
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve))
      await wrapper.vm.$nextTick()
    }
    return { wrapper, map, tapMap, isPlaceOpen, isRouteOpen, settle }
  }

  it.each(['route first', 'place first'])(
    'opens the place when a tap also hits a route (%s)',
    async (order) => {
      const { tapMap, isPlaceOpen, isRouteOpen, settle } = await mountWithMap()
      const hits = [
        () => layers.clickRoute(ROUTE),
        () => layers.selectItem(ITEM),
      ]
      if (order === 'place first') hits.reverse()
      tapMap()
      for (const hit of hits) hit()
      await settle()

      expect(isPlaceOpen()).toBe(true)
      expect(isRouteOpen()).toBe(false)
    },
  )

  it('swaps the card without a close in between', async () => {
    const { wrapper, tapMap, isRouteOpen, settle } = await mountWithMap()
    tapMap()
    layers.selectItem(ITEM)
    await settle()
    layers.clickRoute(ROUTE)
    tapMap()
    await settle()

    expect(isRouteOpen()).toBe(true)
    expect(wrapper.emitted('cardOpenChange')).toEqual([[true]])
  })

  it('closes the card on a tap that hits nothing', async () => {
    const { wrapper, tapMap, isPlaceOpen, settle } = await mountWithMap()
    tapMap()
    layers.selectItem(ITEM)
    await settle()
    tapMap()
    await settle()

    expect(isPlaceOpen()).toBe(false)
    expect(wrapper.emitted('cardOpenChange')).toEqual([[true], [false]])
  })

  it('keeps the padding of the map while a card is open', async () => {
    const { wrapper, settle } = await mountWithMap()
    const inset = () =>
      wrapper.findComponent({ name: 'MapCanvas' }).props('bottomInsetPx')
    const setSheet = (sheetHeightPx: number) =>
      (wrapper.setProps as (props: Record<string, unknown>) => Promise<void>)({
        sheetHeightPx,
      })
    expect(inset()).toBe(300)

    layers.selectItem(ITEM)
    await settle()
    await setSheet(96)
    expect(inset()).toBe(300)

    wrapper.findComponent({ name: 'PinBottomSheet' }).vm.$emit('close')
    await settle()
    expect(inset()).toBe(96)
  })
})

describe('TripMapSurface: a place that Tabiki cannot add to a day', () => {
  async function addPlace() {
    setActivePinia(createPinia())
    const wrapper = mount(TripMapSurface, {
      props: { sheetHeightPx: 300, tripId: 'trip' },
      global: { provide: { [DB_KEY as symbol]: null } },
    })
    const tools = wrapper.findComponent({ name: 'MapLayerControl' })
    const card = wrapper.findComponent({ name: 'PinBottomSheet' })
    tools.vm.$emit('select-result', 'museum')
    await flushPromises()
    const add = async () => {
      card.vm.$emit('add-to-day', 'day-1')
      await flushPromises()
    }
    await add()
    return { tools, card, add }
  }

  beforeEach(() => pinState.promote.mockReset())

  it('says that the place is not in the plan, and a second tap saves it', async () => {
    pinState.promote
      .mockRejectedValueOnce(new Error('no'))
      .mockResolvedValueOnce({ pin: {}, item: { id: 'new', name: 'Museum' } })
    const { card, add } = await addPlace()
    expect(card.props('visible')).toBe(true)
    expect(card.props('problem')).toBe(
      'This place is not in the plan. Try again.',
    )

    await add()
    expect(pinState.promote).toHaveBeenCalledTimes(2)
    expect(card.props('problem')).toBe('')
    expect(card.props('item')).toMatchObject({ id: 'new' })
  })

  it('says that the phone is full', async () => {
    pinState.promote.mockRejectedValueOnce(new Error('SQLITE_FULL'))
    const { card } = await addPlace()
    expect(card.props('problem')).toContain('This phone is full')
  })

  it('does not show the problem on the card of another place', async () => {
    pinState.promote.mockRejectedValueOnce(new Error('no'))
    const { tools, card } = await addPlace()
    tools.vm.$emit('select-result', 'garden')
    await flushPromises()
    expect(card.props('problem')).toBe('')
  })
})
