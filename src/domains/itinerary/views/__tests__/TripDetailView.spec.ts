import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { useRoute } from 'vue-router'
import { createPinia, setActivePinia } from 'pinia'
import TripDetailView from '../TripDetailView.vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'

const loadTripSpy = vi.fn().mockResolvedValue(undefined)
const clearSpy = vi.fn()
const emptyMap = new Map()
const setTripViewModeSpy = vi.fn()
const initializeToFullTripSpy = vi.fn()
const resetViewportSpy = vi.fn()
const startRouteLayerSpy = vi.fn()
const stopRouteLayerSpy = vi.fn()

const mockContext = {
  loadTrip: loadTripSpy,
  clear: clearSpy,
  loading: false,
  error: null as string | null,
  isLoaded: false,
  trip: null as { name: string } | null,
  days: [] as Array<{ id: string; day_number: number }>,
  items: [] as Array<{
    id: string
    day_id?: string
    type?: string
    name?: string
    time_start?: string
    sort_order?: number
  }>,
  itemsByDayId: emptyMap as ReadonlyMap<string, readonly { id: string }[]>,
}

const mockPreferences = {
  tripViewMode: 'cards' as 'cards' | 'list',
  setTripViewMode: setTripViewModeSpy,
}

const mockViewport = {
  windowStart: 0,
  windowEnd: 0,
  isPlaying: false,
  activeItem: null as { id: string } | null,
  initializeToFullTrip: initializeToFullTripSpy,
  reset: resetViewportSpy,
}

vi.mock('@/domains/trip/stores/trip-context-store', () => ({
  useTripContextStore: () => mockContext,
}))

vi.mock('@/shared/stores/preferences-store', () => ({
  usePreferencesStore: () => mockPreferences,
}))

vi.mock('@/domains/itinerary/stores/trip-viewport-store', () => ({
  useTripViewportStore: () => mockViewport,
}))

vi.mock('@/domains/route/stores/route-layer-store', () => ({
  useRouteLayerStore: () => ({
    start: startRouteLayerSpy,
    stop: stopRouteLayerSpy,
  }),
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRoute: vi.fn() }
})

vi.mock('@/domains/trip/repositories/TripRepository', () => ({
  TripRepository: vi.fn().mockImplementation(() => ({
    findWithEverything: vi.fn().mockResolvedValue(null),
  })),
}))

vi.mock('@/domains/itinerary/components/DayList.vue', () => ({
  default: { template: '<div data-testid="cards-view" />' },
}))

vi.mock('@/domains/itinerary/components/ItemListFallbackView.vue', () => ({
  default: { template: '<div data-testid="list-view" />' },
}))

vi.mock('@/domains/itinerary/components/MapResizablePanel.vue', () => ({
  default: { template: '<div data-testid="map-panel"><slot /></div>' },
}))

vi.mock('@/domains/map/components/TripMapSurface.vue', () => ({
  default: { template: '<div data-testid="trip-map-surface" />' },
}))

vi.mock('@/domains/itinerary/components/TimelineStrip.vue', () => ({
  default: {
    template: `
      <button
        data-testid="timeline-strip"
        @click="$emit('select-item', {
          id: 'item-1',
          day_id: 'day-1',
          type: 'activity',
          name: 'Senso-ji Temple',
          time_start: '09:00',
          sort_order: 0,
        })"
      ></button>
    `,
  },
}))

vi.mock('@/domains/itinerary/components/ItemModal.vue', () => ({
  default: {
    props: ['item'],
    template: '<div data-testid="item-modal">{{ item?.name }}</div>',
  },
}))

function mountView(slug: string | string[], db: unknown = {}) {
  vi.mocked(useRoute).mockReturnValue({
    params: { slug },
  } as unknown as ReturnType<typeof useRoute>)

  return mount(TripDetailView, {
    global: {
      provide: { [DB_KEY as symbol]: db },
    },
  })
}

describe('TripDetailView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()

    mockContext.loading = false
    mockContext.error = null
    mockContext.isLoaded = false
    mockContext.trip = null
    mockContext.days = []
    mockContext.items = []
    mockContext.itemsByDayId = emptyMap

    mockPreferences.tripViewMode = 'cards'

    mockViewport.windowStart = 0
    mockViewport.windowEnd = 0
    mockViewport.isPlaying = false
    mockViewport.activeItem = null
  })

  describe('slug extraction from route params', () => {
    it('extracts the first element when slug is an array', async () => {
      mountView(['japan-2026', 'extra'])
      await Promise.resolve()

      expect(loadTripSpy).toHaveBeenCalledWith(
        'japan-2026',
        expect.any(Function),
      )
    })

    it('passes the slug string directly when slug is a string', async () => {
      mountView('tokyo-trip')
      await Promise.resolve()

      expect(loadTripSpy).toHaveBeenCalledWith(
        'tokyo-trip',
        expect.any(Function),
      )
    })
  })

  describe('null database guard', () => {
    it('calls loadTrip with a rejecting resolver when db is not injected', async () => {
      mountView('japan-2026', null)
      await Promise.resolve()

      expect(loadTripSpy).toHaveBeenCalledOnce()
      const [, resolver] = loadTripSpy.mock.calls[0]
      await expect(resolver()).rejects.toThrow('Database not available')
    })
  })

  describe('view mode integration', () => {
    it('renders the cards surface when preferences are set to cards mode', async () => {
      mockContext.isLoaded = true
      mockContext.trip = { name: 'Japan 2026' }
      mockContext.days = [{ id: 'day-1', day_number: 1 }]
      mockContext.items = [{ id: 'item-1' }]

      const wrapper = mountView('japan-2026')
      await Promise.resolve()

      expect(wrapper.find('[data-testid="cards-view"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="list-view"]').exists()).toBe(false)
      expect(wrapper.text()).toContain('Japan 2026')
    })

    it('renders list mode with the map panel when preferences are set to list mode', async () => {
      mockPreferences.tripViewMode = 'list'
      mockContext.isLoaded = true
      mockContext.trip = { name: 'Japan 2026' }
      mockContext.days = [{ id: 'day-1', day_number: 1 }]
      mockContext.items = [{ id: 'item-1' }]

      const wrapper = mountView('japan-2026')
      await Promise.resolve()

      expect(wrapper.find('[data-testid="list-view"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="map-panel"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="trip-map-surface"]').exists()).toBe(
        true,
      )
      expect(wrapper.find('[data-testid="cards-view"]').exists()).toBe(false)
    })

    it('persists view mode changes through the preferences store', async () => {
      mockContext.isLoaded = true
      mockContext.trip = { name: 'Japan 2026' }
      mockContext.days = [{ id: 'day-1', day_number: 1 }]
      mockContext.items = [{ id: 'item-1' }]

      const wrapper = mountView('japan-2026')
      await Promise.resolve()

      await wrapper.get('button:last-child').trigger('click')

      expect(setTripViewModeSpy).toHaveBeenCalledWith('list')
    })
  })

  describe('viewport lifecycle', () => {
    it('initializes the viewport to the full trip when days are available and the window is empty', async () => {
      mockContext.isLoaded = true
      mockContext.days = [{ id: 'day-1', day_number: 1 }]

      mountView('japan-2026')
      await Promise.resolve()

      expect(initializeToFullTripSpy).toHaveBeenCalledOnce()
    })

    it('does not reinitialize the viewport when a window is already set', async () => {
      mockContext.isLoaded = true
      mockContext.days = [{ id: 'day-1', day_number: 1 }]
      mockViewport.windowStart = 100
      mockViewport.windowEnd = 200

      mountView('japan-2026')
      await Promise.resolve()

      expect(initializeToFullTripSpy).not.toHaveBeenCalled()
    })
  })

  describe('timeline strip integration', () => {
    it('mounts the timeline strip for trips with timed items and opens the modal from strip selection', async () => {
      mockContext.isLoaded = true
      mockContext.trip = { name: 'Japan 2026' }
      mockContext.days = [{ id: 'day-1', day_number: 1 }]
      mockContext.items = [
        {
          id: 'item-1',
          day_id: 'day-1',
          type: 'activity',
          name: 'Senso-ji Temple',
          time_start: '09:00',
          sort_order: 0,
        },
      ]
      mockContext.itemsByDayId = new Map([['day-1', mockContext.items]])

      const wrapper = mountView('japan-2026')
      await Promise.resolve()

      expect(wrapper.find('[data-testid="timeline-strip"]').exists()).toBe(true)

      await wrapper.get('[data-testid="timeline-strip"]').trigger('click')

      expect(wrapper.get('[data-testid="item-modal"]').text()).toContain(
        'Senso-ji Temple',
      )
    })
  })

  describe('lifecycle: context cleanup', () => {
    it('clears trip context and resets the viewport on unmount', async () => {
      const wrapper = mountView('japan-2026')
      await Promise.resolve()

      expect(clearSpy).not.toHaveBeenCalled()
      expect(resetViewportSpy).not.toHaveBeenCalled()
      expect(stopRouteLayerSpy).not.toHaveBeenCalled()

      wrapper.unmount()

      expect(resetViewportSpy).toHaveBeenCalledOnce()
      expect(clearSpy).toHaveBeenCalledOnce()
      expect(stopRouteLayerSpy).toHaveBeenCalledOnce()
    })
  })
})
