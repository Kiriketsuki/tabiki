import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { useRoute } from 'vue-router'
import { createPinia, setActivePinia } from 'pinia'
import TripDetailView from '../TripDetailView.vue'
import { PlainError } from '@/domains/trip-data/services/plain-error'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import type {
  PersistedDay,
  PersistedDestination,
} from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'

const loadTripSpy = vi.fn().mockResolvedValue(undefined)
const clearSpy = vi.fn()
const patchTripSpy = vi.fn()
const refreshSpy = vi.fn()
const updateSpy = vi.fn()
const findWithEverythingSpy = vi.fn().mockResolvedValue(null)
const findDaysByTripIdSpy = vi.fn().mockResolvedValue([])
const getNextDayNumberSpy = vi.fn().mockResolvedValue(1)
const createDaySpy = vi.fn().mockResolvedValue(undefined)
const addTripDaySpy = vi.fn()
const removeEmptyDaysSpy = vi.fn()
const saveDaysSpy = vi.fn().mockResolvedValue(undefined)
const promotePoiToItinerarySpy = vi.fn().mockResolvedValue(undefined)
const emptyMap = new Map<string, readonly PersistedItem[]>()
const resetViewportSpy = vi.fn()
const startRouteLayerSpy = vi.fn()
const stopRouteLayerSpy = vi.fn()

function makeDay(overrides: Partial<PersistedDay> = {}): PersistedDay {
  return {
    id: 'day-1',
    trip_id: 'trip-1',
    format_version: '1',
    date: '2026-06-01',
    day_number: 1,
    body: '',
    ...overrides,
  }
}

function makeItem(overrides: Partial<PersistedItem> = {}): PersistedItem {
  return {
    id: 'item-1',
    day_id: 'day-1',
    type: 'activity',
    name: 'Visit temple',
    sort_order: 0,
    ...overrides,
  }
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}

const mockContext = {
  loadTrip: loadTripSpy,
  clear: clearSpy,
  patchTrip: patchTripSpy,
  loading: false,
  error: null as string | null,
  isLoaded: false,
  readOnly: false,
  hasCosts: true,
  fullTrip: undefined as object | undefined,
  trip: null as {
    name: string
    id?: string
    slug?: string
    start_date?: string
    end_date?: string
    home_currency?: string
  } | null,
  days: [] as PersistedDay[],
  items: [] as PersistedItem[],
  itemsByDayId: emptyMap as ReadonlyMap<string, readonly PersistedItem[]>,
  pins: [] as PersistedPin[],
  bookings: [] as Array<Record<string, unknown>>,
  destinations: [] as PersistedDestination[],
  refresh: refreshSpy,
}

const setSheetDetentSpy = vi.fn()

const mockPreferences = {
  getSheetDetent: vi.fn(() => 'half'),
  setSheetDetent: setSheetDetentSpy,
  hasCompletedFirstTrip: false,
  guidedPlanningEnabled: false,
  setFirstTripCompleted: vi.fn(),
  setGuidedPlanningEnabled: vi.fn(),
}

const mockViewport = {
  windowStart: 0,
  windowEnd: 0,
  isPlaying: false,
  activeItem: null as { id: string } | null,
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

vi.mock('@/domains/map/stores/use-map-core', () => ({
  useMapCoreStore: () => ({ map: null }),
}))

vi.mock('@/domains/map/stores/use-pin-store', () => ({
  usePinStore: () => ({
    promotePoiToItinerary: promotePoiToItinerarySpy,
  }),
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRoute: vi.fn(),
    useRouter: () => ({ replace: vi.fn() }),
  }
})

vi.mock('@/domains/itinerary/services/day-actions', async (importOriginal) => ({
  ...(await importOriginal()),
  addTripDay: (...args: unknown[]) => addTripDaySpy(...args) as unknown,
  removeEmptyDays: (...args: unknown[]) =>
    removeEmptyDaysSpy(...args) as unknown,
}))

vi.mock('@/domains/trip/repositories/TripRepository', () => ({
  TripRepository: vi.fn().mockImplementation(() => ({
    findWithEverything: findWithEverythingSpy,
    findById: () => Promise.resolve(mockContext.trip),
    update: updateSpy,
  })),
}))

vi.mock('@/domains/trip/repositories/DayRepository', () => ({
  DayRepository: vi.fn().mockImplementation(() => ({
    findByTripId: findDaysByTripIdSpy,
    getNextDayNumber: getNextDayNumberSpy,
    create: createDaySpy,
    findContent: () =>
      Promise.resolve({ withStops: new Set(), withPins: new Set() }),
    saveDays: saveDaysSpy,
  })),
}))

vi.mock('@/lib/trkip-format/ids/generate-id', () => ({
  generateNanoid: () => 'generated-day-id',
}))

vi.mock('@/domains/trip/components/NewTripModal.vue', () => ({
  default: {
    props: ['open', 'mode', 'initialValues', 'errorMessage'],
    emits: ['close', 'submit'],
    template:
      '<div data-testid="new-trip-modal" :data-open="open" :data-error="errorMessage ?? \'\'">' +
      "<button data-testid=\"new-trip-modal-submit\" @click=\"$emit('submit', { name: 'Updated', start_date: '2026-06-02', end_date: '2026-06-11' })\" />" +
      '</div>',
  },
}))

vi.mock('@/domains/map/components/TripMapSurface.vue', () => ({
  default: { template: '<div data-testid="trip-map-surface" />' },
}))

vi.mock('@/domains/map/components/CompassRosette.vue', () => ({
  default: { template: '<div data-testid="compass-rosette" />' },
}))

vi.mock('../../components/SheetPlanTab.vue', () => ({
  default: {
    name: 'SheetPlanTab',
    props: [
      'days',
      'itemsByDayId',
      'todayId',
      'tripTitle',
      'outOfRangeDayCount',
      'unscheduledPins',
      'assigningPinId',
      'highlightedDayNumbers',
    ],
    emits: ['createItem', 'selectItem', 'addDay', 'assignPin'],
    template:
      '<div data-testid="sheet-plan-tab" :data-unscheduled-count="String(unscheduledPins?.length ?? 0)" :data-warning-count="String(outOfRangeDayCount ?? 0)">' +
      '<button data-testid="sheet-plan-tab-add-day" @click="$emit(\'addDay\')" />' +
      '<button data-testid="sheet-plan-tab-assign-pin" @click="$emit(\'assignPin\', { pin: unscheduledPins?.[0], dayId: days[0]?.id })" />' +
      '<button data-testid="sheet-plan-tab-create-item" @click="$emit(\'createItem\', days[1]?.id ?? days[0]?.id)" />' +
      '<button data-testid="sheet-plan-tab-select-item" @click="$emit(\'selectItem\', itemsByDayId.get(days[0]?.id)?.[0])" />' +
      '</div>',
  },
}))

vi.mock('../../components/SheetBookingsTab.vue', () => ({
  default: {
    props: ['bookings', 'currency'],
    template:
      '<div data-testid="sheet-bookings-tab" :data-currency="currency" :data-first-booking-currency="bookings?.[0]?.currency ?? \'\'" />',
  },
}))

vi.mock('../../components/SheetBudgetTab.vue', () => ({
  default: {
    props: ['spent', 'currency', 'categories'],
    template:
      '<div data-testid="sheet-budget-tab" :data-currency="currency" />',
  },
}))

vi.mock('../../components/ItemModal.vue', () => ({
  default: {
    props: ['item', 'mode', 'dayId'],
    template:
      '<div data-testid="item-modal" :data-mode="mode" :data-day-id="dayId ?? \'\'">{{ item?.name }}</div>',
  },
}))

function mountView(
  slug: string | string[],
  db: unknown = {},
  query: Record<string, string> = {},
) {
  vi.mocked(useRoute).mockReturnValue({
    params: { slug },
    query,
    path: '/',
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
    addTripDaySpy.mockResolvedValue(null)

    mockContext.loading = false
    mockContext.error = null
    mockContext.isLoaded = false
    mockContext.trip = null
    mockContext.fullTrip = undefined
    mockContext.days = []
    mockContext.items = []
    mockContext.itemsByDayId = emptyMap
    mockContext.pins = []
    mockContext.destinations = []

    mockViewport.windowStart = 0
    mockViewport.windowEnd = 0
    mockViewport.isPlaying = false
    mockViewport.activeItem = null

    patchTripSpy.mockReset()
    refreshSpy.mockReset()
    refreshSpy.mockResolvedValue(undefined)
    updateSpy.mockReset()
    findWithEverythingSpy.mockReset()
    findWithEverythingSpy.mockResolvedValue(null)
    findDaysByTripIdSpy.mockReset()
    findDaysByTripIdSpy.mockImplementation(() =>
      Promise.resolve(mockContext.days),
    )
    getNextDayNumberSpy.mockReset()
    getNextDayNumberSpy.mockResolvedValue(1)
    createDaySpy.mockReset()
    createDaySpy.mockResolvedValue(undefined)
    saveDaysSpy.mockReset()
    saveDaysSpy.mockResolvedValue(undefined)
    promotePoiToItinerarySpy.mockReset()
    promotePoiToItinerarySpy.mockResolvedValue(undefined)

    mockPreferences.hasCompletedFirstTrip = false
    mockPreferences.guidedPlanningEnabled = false
    mockPreferences.setFirstTripCompleted.mockReset()
    mockPreferences.setGuidedPlanningEnabled.mockReset()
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

  describe('the mark for today', () => {
    afterEach(() => vi.useRealTimers())

    it('marks the right day at 07:00 in Singapore', async () => {
      vi.useFakeTimers({
        now: new Date('2026-06-01T23:00:00Z'),
        toFake: ['Date'],
      })
      mockContext.isLoaded = true
      mockContext.trip = { name: 'Singapore Trip' }
      mockContext.days = [
        makeDay({ cities: ['Singapore'] }),
        makeDay({
          id: 'day-2',
          date: '2026-06-02',
          day_number: 2,
          cities: ['Singapore'],
        }),
      ]
      mockContext.destinations = [
        {
          id: 'dest-1',
          trip_id: 'trip-1',
          name: 'Singapore',
          lat: 1.3521,
          lng: 103.8198,
          sort_order: 0,
        },
      ]
      const wrapper = mountView('singapore-trip')
      await flushPromises()

      const plan = wrapper.findComponent({ name: 'SheetPlanTab' })
      expect(plan.props('todayId')).toBe('day-2')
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

  describe('tripRangeLabel', () => {
    it('renders the dates in words when end_date differs from start_date', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        name: 'Japan 2026',
        start_date: '2026-06-01',
        end_date: '2026-06-10',
      }

      const wrapper = mountView('japan-2026')
      await Promise.resolve()

      expect(wrapper.get('.trip-detail__banner-range').text()).toBe(
        '1 to 10 Jun 2026 · 10 days',
      )
    })

    it('renders just the start date when start_date equals end_date (single-day trip)', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        name: 'Day Trip',
        start_date: '2026-06-01',
        end_date: '2026-06-01',
      }

      const wrapper = mountView('day-trip')
      await Promise.resolve()

      expect(wrapper.get('.trip-detail__banner-range').text()).toBe(
        '1 Jun 2026 · 1 day',
      )
    })

    it('returns empty string when start_date is absent', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        name: 'No Dates Trip',
        start_date: '',
        end_date: '',
      }

      const wrapper = mountView('no-dates')
      await Promise.resolve()

      expect(wrapper.find('.trip-detail__banner-range').exists()).toBe(false)
    })

    it('renders just the start date when end_date is empty string', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        name: 'Half Dates Trip',
        start_date: '2026-06-01',
        end_date: '',
      }

      const wrapper = mountView('half-dates')
      await Promise.resolve()

      expect(wrapper.get('.trip-detail__banner-range').text()).toBe(
        '1 Jun 2026',
      )
    })
  })

  describe('edit trip wiring (banner → NewTripModal → patchTrip)', () => {
    const loadedTrip = {
      id: 'trip-1',
      name: 'Japan 2026',
      start_date: '2026-06-01',
      end_date: '2026-06-10',
    }

    it('opens the edit modal with the current trip values when the banner is activated', async () => {
      mockContext.isLoaded = true
      mockContext.trip = loadedTrip

      const wrapper = mountView('japan-2026')
      await Promise.resolve()

      const modal = wrapper.find('[data-testid="new-trip-modal"]')
      expect(modal.attributes('data-open')).toBe('false')

      await wrapper.get('.trip-detail__banner [role="button"]').trigger('click')
      await wrapper.vm.$nextTick()

      expect(modal.attributes('data-open')).toBe('true')
      expect(modal.attributes('data-error')).toBe('')
    })

    it('invokes context.patchTrip with the submitted payload and closes the modal on success', async () => {
      mockContext.isLoaded = true
      mockContext.trip = loadedTrip
      patchTripSpy.mockResolvedValue(undefined)

      const wrapper = mountView('japan-2026')
      await Promise.resolve()

      await wrapper.get('.trip-detail__banner [role="button"]').trigger('click')
      await wrapper.vm.$nextTick()
      await wrapper
        .find('[data-testid="new-trip-modal-submit"]')
        .trigger('click')
      await wrapper.vm.$nextTick()

      expect(patchTripSpy).toHaveBeenCalledOnce()
      const [payload, updateFn] = patchTripSpy.mock.calls[0]
      expect(payload).toEqual({
        name: 'Updated',
        start_date: '2026-06-02',
        end_date: '2026-06-11',
      })
      expect(typeof updateFn).toBe('function')

      expect(
        wrapper.find('[data-testid="new-trip-modal"]').attributes('data-open'),
      ).toBe('false')
    })

    it('compares the saved trip with the values from the start of the form', async () => {
      mockContext.isLoaded = true
      mockContext.trip = loadedTrip
      patchTripSpy.mockResolvedValue(undefined)
      const wrapper = mountView('japan-2026')
      await flushPromises()
      await wrapper.get('.trip-detail__banner--tappable').trigger('click')

      // The page reads the trip again while the form is open.
      mockContext.trip = { ...loadedTrip, start_date: '2026-12-01' }
      await wrapper
        .find('[data-testid="new-trip-modal-submit"]')
        .trigger('click')
      const [payload, updateFn] = patchTripSpy.mock.calls[0]
      saveDaysSpy.mockClear()
      await updateFn({ ...loadedTrip, ...payload })

      const { name, start_date, end_date } = loadedTrip
      expect(saveDaysSpy.mock.calls[0][1].trip).toEqual({
        name,
        start_date,
        end_date,
      })
    })

    it('saves nothing when the form was never open', async () => {
      mockContext.isLoaded = true
      mockContext.trip = loadedTrip
      const wrapper = mountView('japan-2026')
      await flushPromises()
      const modal = wrapper.get('[data-testid="new-trip-modal"]')
      await modal.get('[data-testid="new-trip-modal-submit"]').trigger('click')
      expect(patchTripSpy).not.toHaveBeenCalled()
      expect(modal.attributes('data-error')).toContain('Open the form again.')
    })

    it.each([
      ['Enter', 'keydown.enter'],
      [' ', 'keydown.space'],
    ])(
      'opens the edit modal when the banner receives %s key activation',
      async (key) => {
        mockContext.isLoaded = true
        mockContext.trip = loadedTrip

        const wrapper = mountView('japan-2026')
        await Promise.resolve()

        const modal = wrapper.find('[data-testid="new-trip-modal"]')
        expect(modal.attributes('data-open')).toBe('false')

        await wrapper
          .get('.trip-detail__banner [role="button"]')
          .trigger('keydown', { key })
        await wrapper.vm.$nextTick()

        expect(modal.attributes('data-open')).toBe('true')
      },
    )

    it('surfaces a user-visible error and keeps the modal open when patchTrip rejects', async () => {
      mockContext.isLoaded = true
      mockContext.trip = loadedTrip
      mockContext.error = 'Database write failed'
      patchTripSpy.mockRejectedValue(new Error('Database write failed'))

      const wrapper = mountView('japan-2026')
      await Promise.resolve()

      await wrapper.get('.trip-detail__banner [role="button"]').trigger('click')
      await wrapper.vm.$nextTick()
      await wrapper
        .find('[data-testid="new-trip-modal-submit"]')
        .trigger('click')
      await wrapper.vm.$nextTick()
      await wrapper.vm.$nextTick()

      const modal = wrapper.find('[data-testid="new-trip-modal"]')
      expect(modal.attributes('data-open')).toBe('true')
      expect(modal.attributes('data-error')).toBe('Database write failed')
    })
  })

  describe('display currency wiring', () => {
    const baseTrip = {
      id: 'trip-1',
      name: 'Euro Trip',
      start_date: '2026-06-01',
      end_date: '2026-06-10',
      home_currency: 'EUR',
    }

    it('uses trip home currency for bookings totals and row fallback', async () => {
      mockContext.isLoaded = true
      mockContext.trip = baseTrip
      mockContext.bookings = [
        {
          id: 'booking-1',
          type: 'flight',
          name: 'Paris flight',
          cost_amount: 120,
          cost_currency: null,
          status: 'confirmed',
        },
      ]

      const wrapper = mountView('euro-trip', {}, { sheet: 'bookings' })
      await Promise.resolve()

      const bookingsTab = wrapper.find('[data-testid="sheet-bookings-tab"]')
      expect(bookingsTab.attributes('data-currency')).toBe('EUR')
      expect(bookingsTab.attributes('data-first-booking-currency')).toBe('EUR')
    })

    it('shows a price without a currency in the one of the budget', async () => {
      mockContext.isLoaded = true
      mockContext.trip = baseTrip
      const budget_plan = { home_currency: 'SGD' }
      const none = { days: [], items: [], destinations: [], tags: [] }
      mockContext.fullTrip = { trip: baseTrip, ...none, budget_plan }
      mockContext.bookings = [
        { id: 'booking-1', type: 'flight', cost_amount: 120 },
      ]

      const wrapper = mountView('euro-trip', {}, { sheet: 'bookings' })
      await Promise.resolve()

      const bookingsTab = wrapper.find('[data-testid="sheet-bookings-tab"]')
      expect(bookingsTab.attributes('data-first-booking-currency')).toBe('SGD')
    })

    it('preserves explicit booking-row currency while totals use trip home currency', async () => {
      mockContext.isLoaded = true
      mockContext.trip = baseTrip
      mockContext.bookings = [
        {
          id: 'booking-1',
          type: 'flight',
          name: 'Tokyo flight',
          cost_amount: 50000,
          cost_currency: 'JPY',
          status: 'confirmed',
        },
      ]

      const wrapper = mountView('euro-trip', {}, { sheet: 'bookings' })
      await Promise.resolve()

      const bookingsTab = wrapper.find('[data-testid="sheet-bookings-tab"]')
      expect(bookingsTab.attributes('data-currency')).toBe('EUR')
      expect(bookingsTab.attributes('data-first-booking-currency')).toBe('JPY')
    })

    it('uses trip home currency for the budget summary', async () => {
      mockContext.isLoaded = true
      mockContext.trip = baseTrip
      mockContext.bookings = [
        {
          id: 'booking-1',
          type: 'flight',
          name: 'Paris flight',
          cost_amount: 120,
          cost_currency: null,
          status: 'confirmed',
        },
      ]

      const wrapper = mountView('euro-trip', {}, { sheet: 'budget' })
      await Promise.resolve()

      const budgetTab = wrapper.find('[data-testid="sheet-budget-tab"]')
      expect(budgetTab.attributes('data-currency')).toBe('EUR')
    })
  })

  describe('plan tab modal wiring', () => {
    it('handles add-day from the plan tab via day creation and trip refresh', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        id: 'trip-1',
        slug: 'japan-2026',
        name: 'Japan 2026',
        start_date: '2026-06-01',
        end_date: '2026-06-02',
      }
      mockContext.days = [
        makeDay({ id: 'day-1', day_number: 1 }),
        makeDay({ id: 'day-2', day_number: 2, date: '2026-06-02' }),
      ]
      mockContext.itemsByDayId = new Map([
        ['day-1', [makeItem()]],
        ['day-2', []],
      ])
      addTripDaySpy.mockResolvedValue({ end_date: '2026-06-03' })
      refreshSpy.mockImplementation(
        async (findWithEverything: (slug: string) => Promise<unknown>) => {
          await findWithEverything('japan-2026')
        },
      )

      const wrapper = mountView('japan-2026')
      await flushPromises()

      await wrapper
        .get('[data-testid="sheet-plan-tab-add-day"]')
        .trigger('click')
      await flushPromises()

      expect(addTripDaySpy).toHaveBeenCalledWith(expect.anything(), 'trip-1')
      expect(patchTripSpy).toHaveBeenCalledWith(
        { end_date: '2026-06-03' },
        expect.any(Function),
      )
      expect(createDaySpy).not.toHaveBeenCalled()
      expect(refreshSpy).toHaveBeenCalledOnce()
      expect(findWithEverythingSpy).toHaveBeenCalledWith('japan-2026')
    })

    it('opens the edit modal when add-day is requested before trip dates are set', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        id: 'trip-1',
        slug: 'idea-trip',
        name: 'Idea Trip',
        start_date: '',
        end_date: '',
      }

      const wrapper = mountView('idea-trip')
      await flushPromises()

      expect(
        wrapper.find('[data-testid="new-trip-modal"]').attributes('data-open'),
      ).toBe('false')

      await wrapper
        .get('[data-testid="sheet-plan-tab-add-day"]')
        .trigger('click')
      await flushPromises()

      expect(createDaySpy).not.toHaveBeenCalled()
      expect(refreshSpy).not.toHaveBeenCalled()
      expect(
        wrapper.find('[data-testid="new-trip-modal"]').attributes('data-open'),
      ).toBe('true')
    })

    it('shows a local alert and does not open the edit modal when add-day creation fails', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        id: 'trip-1',
        slug: 'japan-2026',
        name: 'Japan 2026',
        start_date: '2026-06-01',
        end_date: '2026-06-01',
      }
      mockContext.days = [makeDay()]
      addTripDaySpy.mockRejectedValue(new Error('insert failed'))

      const wrapper = mountView('japan-2026')
      await flushPromises()

      await wrapper
        .get('[data-testid="sheet-plan-tab-add-day"]')
        .trigger('click')
      await flushPromises()

      expect(wrapper.get('.trip-detail__add-day-error').text()).toBe(
        'Tabiki could not add the day. Try again.',
      )
      expect(
        wrapper.find('[data-testid="new-trip-modal"]').attributes('data-open'),
      ).toBe('false')
      expect(refreshSpy).not.toHaveBeenCalled()
    })

    it('shows the reason when the next day is over the limit', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        id: 'portugal-sample',
        slug: 'portugal-sample',
        name: 'Portugal Sample',
        start_date: '2027-05-10',
        end_date: '2029-10-25',
      }
      mockContext.days = [makeDay()]
      const message =
        'This trip is too long for Tabiki. It has more than 900 days. Look at the year of its dates.'
      addTripDaySpy.mockRejectedValueOnce(new PlainError(message))
      const wrapper = mountView('portugal-sample')
      await flushPromises()
      // Opening the trip can fill gaps and refresh before the tap.
      const beforeTap = refreshSpy.mock.calls.length
      await wrapper
        .get('[data-testid="sheet-plan-tab-add-day"]')
        .trigger('click')
      await flushPromises()
      expect(addTripDaySpy).toHaveBeenCalledOnce()
      expect(wrapper.get('.trip-detail__add-day-error').text()).toBe(message)
      expect(refreshSpy).toHaveBeenCalledTimes(beforeTap)
    })

    it('adds two days for two quick taps, one after the other', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        id: 'trip-1',
        slug: 'japan-2026',
        name: 'Japan 2026',
        start_date: '2026-06-01',
        end_date: '2026-06-01',
      }
      mockContext.days = [makeDay()]
      const first = createDeferred<{ end_date: string }>()
      addTripDaySpy
        .mockReturnValueOnce(first.promise)
        .mockResolvedValue({ end_date: '2026-06-03' })

      const wrapper = mountView('japan-2026')
      await flushPromises()

      const planTab = wrapper.getComponent({ name: 'SheetPlanTab' })
      planTab.vm.$emit('addDay')
      planTab.vm.$emit('addDay')
      await flushPromises()
      expect(addTripDaySpy).toHaveBeenCalledOnce()

      first.resolve({ end_date: '2026-06-02' })
      await flushPromises()
      expect(addTripDaySpy).toHaveBeenCalledTimes(2)
    })

    it('keeps a slow add-day on its own trip after the person leaves', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        id: 'trip-1',
        slug: 'japan-2026',
        name: 'Japan 2026',
        start_date: '2026-06-01',
        end_date: '2026-06-01',
      }
      mockContext.days = [makeDay()]
      const first = createDeferred<{ end_date: string }>()
      addTripDaySpy
        .mockReturnValueOnce(first.promise)
        .mockResolvedValue({ end_date: '2026-06-03' })

      const wrapper = mountView('japan-2026')
      await flushPromises()
      const planTab = wrapper.getComponent({ name: 'SheetPlanTab' })
      planTab.vm.$emit('addDay')
      planTab.vm.$emit('addDay')
      await flushPromises()

      // The store now holds the trip that the person opened next.
      mockContext.trip = { ...mockContext.trip, id: 'trip-2' }
      first.resolve({ end_date: '2026-06-02' })
      await flushPromises()

      expect(addTripDaySpy.mock.calls.map((call) => call[1])).toEqual([
        'trip-1',
        'trip-1',
      ])
      expect(patchTripSpy).not.toHaveBeenCalled()
      expect(refreshSpy).not.toHaveBeenCalled()
    })

    it('repairs missing scaffolded days on mount when the trip has dates', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        id: 'trip-1',
        slug: 'japan-2026',
        name: 'Japan 2026',
        start_date: '2026-06-01',
        end_date: '2026-06-02',
      }
      mockContext.days = []
      findDaysByTripIdSpy.mockResolvedValue([])
      refreshSpy.mockImplementation(
        async (findWithEverything: (slug: string) => Promise<unknown>) => {
          await findWithEverything('japan-2026')
        },
      )

      mountView('japan-2026')
      await flushPromises()

      const newDay = {
        id: 'generated-day-id',
        trip_id: 'trip-1',
        format_version: '1.0',
        body: '',
      }
      expect(saveDaysSpy).toHaveBeenCalledExactlyOnceWith(
        'trip-1',
        {
          trip: { start_date: '2026-06-01', end_date: '2026-06-02' },
          days: [],
        },
        {
          create: [
            { ...newDay, date: '2026-06-01', day_number: 1 },
            { ...newDay, date: '2026-06-02', day_number: 2 },
          ],
          change: [],
          removeIds: [],
          movePins: [],
        },
      )
      expect(refreshSpy).toHaveBeenCalledOnce()
      expect(setSheetDetentSpy).not.toHaveBeenCalled()
    })

    it('reads the trip again after a repair that only removes a day', async () => {
      const days = [
        makeDay({ id: 'first', date: '2026-06-01', day_number: 1 }),
        makeDay({ id: 'second', date: '2026-06-01', day_number: 2 }),
      ]
      mockContext.isLoaded = true
      mockContext.trip = {
        id: 'trip-1',
        slug: 'japan-2026',
        name: 'Japan 2026',
        start_date: '2026-06-01',
        end_date: '2026-06-01',
      }
      mockContext.days = days
      findDaysByTripIdSpy.mockResolvedValue(days)

      mountView('japan-2026')
      await flushPromises()

      expect(saveDaysSpy).toHaveBeenCalledExactlyOnceWith(
        'trip-1',
        { trip: { start_date: '2026-06-01', end_date: '2026-06-01' }, days },
        {
          create: [],
          change: [],
          removeIds: ['second'],
          movePins: [],
        },
      )
      expect(refreshSpy).toHaveBeenCalledOnce()
    })

    it('shows a non-blocking follow-up error when scaffold repair fails on mount', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        id: 'trip-1',
        slug: 'japan-2026',
        name: 'Japan 2026',
        start_date: '2026-06-01',
        end_date: '2026-06-02',
      }
      mockContext.days = []
      findDaysByTripIdSpy.mockResolvedValue([])
      saveDaysSpy.mockRejectedValue(new Error('insert failed'))

      const wrapper = mountView('japan-2026')
      await flushPromises()

      expect(wrapper.get('.trip-detail__follow-up-error').text()).toBe(
        'Tabiki could not add 2026-06-01 and 2026-06-02. Reload to try again.',
      )
      expect(refreshSpy).not.toHaveBeenCalled()
    })

    it('assigns an unscheduled pin and marks the first trip complete', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        id: 'trip-1',
        slug: 'japan-2026',
        name: 'Japan 2026',
        start_date: '2026-06-01',
        end_date: '2026-06-01',
      }
      mockContext.days = [makeDay()]
      mockContext.pins = [
        {
          id: 'pin-1',
          trip_id: 'trip-1',
          source: 'user',
          day_id: null,
          sort_order: null,
          location: {
            lat: 35.0116,
            lng: 135.7681,
            name: 'Place 1',
          },
          poi_data: null,
          created_at: '2026-06-01T09:00:00.000Z',
          updated_at: '2026-06-01T09:00:00.000Z',
        },
      ]

      const wrapper = mountView('japan-2026')
      await flushPromises()

      await wrapper
        .get('[data-testid="sheet-plan-tab-assign-pin"]')
        .trigger('click')
      await flushPromises()

      expect(promotePoiToItinerarySpy).toHaveBeenCalledWith({
        tripId: 'trip-1',
        dayId: 'day-1',
        pin: mockContext.pins[0],
      })
      expect(mockPreferences.setFirstTripCompleted).toHaveBeenCalledWith(true)
      expect(refreshSpy).toHaveBeenCalledOnce()
      expect(wrapper.find('.trip-detail__follow-up-error').exists()).toBe(false)
      expect(wrapper.find('.trip-detail__pin-drop-error').exists()).toBe(false)
      expect(wrapper.find('.trip-detail__add-day-error').exists()).toBe(false)
    })

    it('shows a local error when assigning an unscheduled pin fails', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        id: 'trip-1',
        slug: 'japan-2026',
        name: 'Japan 2026',
        start_date: '2026-06-01',
        end_date: '2026-06-10',
      }
      mockContext.days = [makeDay()]
      mockContext.pins = [
        {
          id: 'pin-1',
          trip_id: 'trip-1',
          source: 'user',
          day_id: null,
          sort_order: null,
          location: {
            lat: 35.0116,
            lng: 135.7681,
            name: 'Place 1',
          },
          poi_data: null,
          created_at: '2026-06-01T09:00:00.000Z',
          updated_at: '2026-06-01T09:00:00.000Z',
        },
      ]
      promotePoiToItinerarySpy.mockRejectedValue(new Error('promote failed'))

      const wrapper = mountView('japan-2026')
      await flushPromises()

      await wrapper
        .get('[data-testid="sheet-plan-tab-assign-pin"]')
        .trigger('click')
      await flushPromises()

      expect(wrapper.get('.trip-detail__follow-up-error').text()).toBe(
        'Tabiki could not add the place to the day. Try again.',
      )
      expect(mockPreferences.setFirstTripCompleted).not.toHaveBeenCalled()
    })

    it('opens ItemModal in create mode with the selected day id', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        id: 'trip-1',
        name: 'Japan 2026',
        start_date: '2026-06-01',
        end_date: '2026-06-10',
      }
      mockContext.days = [
        makeDay({ id: 'day-1', day_number: 1 }),
        makeDay({ id: 'day-2', day_number: 2, date: '2026-06-02' }),
      ]
      mockContext.itemsByDayId = new Map([
        ['day-1', [makeItem()]],
        ['day-2', []],
      ])

      const wrapper = mountView('japan-2026')
      await Promise.resolve()

      await wrapper
        .get('[data-testid="sheet-plan-tab-create-item"]')
        .trigger('click')
      await wrapper.vm.$nextTick()

      const modal = wrapper.get('[data-testid="item-modal"]')
      expect(modal.attributes('data-mode')).toBe('create')
      expect(modal.attributes('data-day-id')).toBe('day-2')
      expect(modal.text()).toBe('')
    })

    it('opens ItemModal in view mode with the selected item', async () => {
      mockContext.isLoaded = true
      mockContext.trip = {
        id: 'trip-1',
        name: 'Japan 2026',
        start_date: '2026-06-01',
        end_date: '2026-06-10',
      }
      const selectedItem = makeItem({
        id: 'item-breakfast',
        name: 'Breakfast at hotel',
      })
      mockContext.days = [makeDay()]
      mockContext.itemsByDayId = new Map([['day-1', [selectedItem]]])

      const wrapper = mountView('japan-2026')
      await Promise.resolve()

      await wrapper
        .get('[data-testid="sheet-plan-tab-select-item"]')
        .trigger('click')
      await wrapper.vm.$nextTick()

      const modal = wrapper.get('[data-testid="item-modal"]')
      expect(modal.attributes('data-mode')).toBe('view')
      expect(modal.attributes('data-day-id')).toBe('day-1')
      expect(modal.text()).toContain('Breakfast at hotel')
    })
  })

  describe('sheet free-drag', () => {
    it('keeps the released height instead of snapping to a detent on pointer release', async () => {
      Object.defineProperty(window, 'innerHeight', {
        value: 1000,
        configurable: true,
      })

      mockContext.isLoaded = true
      mockContext.trip = {
        id: 'trip-1',
        name: 'Japan 2026',
        start_date: '2026-06-01',
        end_date: '2026-06-10',
        home_currency: 'EUR',
      }

      const wrapper = mountView('japan-2026')
      await Promise.resolve()

      const handle = wrapper.find('.trip-detail__handle')
      const sheet = wrapper.find('.trip-detail__sheet')
      ;(handle.element as HTMLElement).setPointerCapture = vi.fn()
      ;(handle.element as HTMLElement).releasePointerCapture = vi.fn()

      const down = new PointerEvent('pointerdown', {
        button: 0,
        clientY: 700,
        pointerId: 1,
        pointerType: 'mouse',
      })
      handle.element.dispatchEvent(down)
      await wrapper.vm.$nextTick()

      window.dispatchEvent(
        Object.assign(new Event('pointermove'), {
          clientY: 350,
          pointerId: 1,
        }),
      )
      await wrapper.vm.$nextTick()

      expect(sheet.attributes('style')).toContain('height: 900px')

      window.dispatchEvent(
        Object.assign(new Event('pointerup'), {
          clientY: 350,
          pointerId: 1,
        }),
      )
      await wrapper.vm.$nextTick()

      expect(sheet.attributes('style')).toContain('height: 900px')
      expect(handle.attributes('aria-valuenow')).toBe('90')
      expect(setSheetDetentSpy).toHaveBeenLastCalledWith('japan-2026', 'full')
    })
  })
})
