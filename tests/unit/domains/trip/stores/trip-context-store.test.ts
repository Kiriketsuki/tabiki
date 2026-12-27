import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeFullTrip(overrides?: Partial<FullTrip>): FullTrip {
  return {
    trip: {
      id: 'japan-2026',
      slug: 'japan-2026',
      format_version: '1.0',
      name: 'Japan 2026',
      start_date: '2026-04-01',
      end_date: '2026-04-10',
      home_currency: 'JPY',
      status: 'planning',
      body: '',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    },
    destinations: [
      {
        id: 'dest-1',
        trip_id: 'japan-2026',
        name: 'Tokyo',
        lat: 35.6762,
        lng: 139.6503,
        country: 'Japan',
        sort_order: 0,
      },
    ],
    days: [
      {
        id: 'day-1',
        trip_id: 'japan-2026',
        format_version: '1.0',
        date: '2026-04-01',
        day_number: 1,
        body: '',
      },
      {
        id: 'day-2',
        trip_id: 'japan-2026',
        format_version: '1.0',
        date: '2026-04-02',
        day_number: 2,
        body: '',
      },
      {
        id: 'day-3',
        trip_id: 'japan-2026',
        format_version: '1.0',
        date: '2026-04-03',
        day_number: 3,
        body: '',
      },
    ],
    items: [
      {
        id: 'item-1',
        day_id: 'day-1',
        type: 'activity',
        name: 'Tokyo Tower',
        time_start: '09:00',
        time_end: '11:00',
        sort_order: 0,
      },
      {
        id: 'item-2',
        day_id: 'day-1',
        type: 'meal',
        name: 'Lunch at Shibuya',
        time_start: '12:00',
        sort_order: 1,
      },
      {
        id: 'item-3',
        day_id: 'day-2',
        type: 'activity',
        name: 'Fushimi Inari',
        time_start: '09:00',
        sort_order: 0,
      },
    ],
    tags: ['asia', 'culture'],
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('useTripContextStore — initial state', () => {
  it('starts with no trip loaded', () => {
    const store = useTripContextStore()

    expect(store.fullTrip).toBeNull()
    expect(store.loading).toBe(false)
    expect(store.error).toBeNull()
    expect(store.isLoaded).toBe(false)
    expect(store.trip).toBeNull()
    expect(store.days).toEqual([])
    expect(store.items).toEqual([])
    expect(store.destinations).toEqual([])
    expect(store.tags).toEqual([])
  })
})

describe('useTripContextStore — loadTrip', () => {
  it('loads a trip successfully', async () => {
    const store = useTripContextStore()
    const fullTrip = makeFullTrip()
    const finder = vi.fn().mockResolvedValue(fullTrip)

    await store.loadTrip('japan-2026', finder)

    expect(finder).toHaveBeenCalledWith('japan-2026')
    expect(store.isLoaded).toBe(true)
    expect(store.loading).toBe(false)
    expect(store.error).toBeNull()
    expect(store.trip?.slug).toBe('japan-2026')
    expect(store.days).toHaveLength(3)
    expect(store.items).toHaveLength(3)
    expect(store.destinations).toHaveLength(1)
    expect(store.tags).toEqual(['asia', 'culture'])
  })

  it('sets error when trip not found', async () => {
    const store = useTripContextStore()
    const finder = vi.fn().mockResolvedValue(null)

    await store.loadTrip('nonexistent', finder)

    expect(store.isLoaded).toBe(false)
    expect(store.error).toBe('Tabiki cannot find this trip')
    expect(store.loading).toBe(false)
  })

  it('drops the previous trip when the next trip is not found', async () => {
    const store = useTripContextStore()
    await store.loadTrip(
      'japan-2026',
      vi.fn().mockResolvedValue(makeFullTrip()),
    )

    await store.loadTrip('nonexistent', vi.fn().mockResolvedValue(null))

    expect(store.trip).toBeNull()
    expect(store.isLoaded).toBe(false)
  })

  it('sets error when finder throws', async () => {
    const store = useTripContextStore()
    const finder = vi.fn().mockRejectedValue(new Error('DB connection failed'))

    await store.loadTrip('japan-2026', finder)

    expect(store.isLoaded).toBe(false)
    expect(store.error).toBe('Tabiki could not open the trip')
    expect(store.loading).toBe(false)
  })

  it('sets generic error for non-Error throws', async () => {
    const store = useTripContextStore()
    const finder = vi.fn().mockRejectedValue('raw string rejection')

    await store.loadTrip('japan-2026', finder)

    expect(store.isLoaded).toBe(false)
    expect(store.error).toBe('Tabiki could not open the trip')
    expect(store.loading).toBe(false)
  })

  it('rejects concurrent loads (loading guard)', async () => {
    const store = useTripContextStore()
    const fullTrip = makeFullTrip()
    // Slow finder that takes time
    const finder = vi
      .fn()
      .mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve(fullTrip), 50)),
      )

    const p1 = store.loadTrip('japan-2026', finder)
    const p2 = store.loadTrip('japan-2026', finder)

    await Promise.all([p1, p2])

    expect(finder).toHaveBeenCalledTimes(1)
  })
})

describe('useTripContextStore — refresh', () => {
  it('updates trip data without setting loading flag', async () => {
    const store = useTripContextStore()
    const fullTrip = makeFullTrip()
    const finder = vi.fn().mockResolvedValue(fullTrip)

    await store.loadTrip('japan-2026', finder)

    const updatedTrip = makeFullTrip({
      items: [
        ...fullTrip.items,
        {
          id: 'item-4',
          day_id: 'day-3',
          type: 'activity',
          name: 'New stop',
          time_start: '10:00',
          sort_order: 0,
        },
      ],
    })
    const refreshFinder = vi.fn().mockResolvedValue(updatedTrip)

    // loading should never be true during refresh
    let loadingWasTrue = false
    const unwatch = store.$subscribe(() => {
      if (store.loading) loadingWasTrue = true
    })

    await store.refresh(refreshFinder)
    unwatch()

    expect(loadingWasTrue).toBe(false)
    expect(store.items).toHaveLength(4)
  })

  it('is a no-op when no trip is loaded', async () => {
    const store = useTripContextStore()
    const finder = vi.fn()

    await store.refresh(finder)

    expect(finder).not.toHaveBeenCalled()
  })

  it('silently ignores refresh errors', async () => {
    const store = useTripContextStore()
    const fullTrip = makeFullTrip()
    const finder = vi.fn().mockResolvedValue(fullTrip)
    await store.loadTrip('japan-2026', finder)

    const failingFinder = vi.fn().mockRejectedValue(new Error('Network error'))
    await store.refresh(failingFinder)

    // Original data should still be intact
    expect(store.isLoaded).toBe(true)
    expect(store.items).toHaveLength(3)
    expect(store.error).toBeNull()
  })

  it('preserves stale data when refresh returns null', async () => {
    const store = useTripContextStore()
    const fullTrip = makeFullTrip()
    const finder = vi.fn().mockResolvedValue(fullTrip)
    await store.loadTrip('japan-2026', finder)

    const nullFinder = vi.fn().mockResolvedValue(null)
    await store.refresh(nullFinder)

    // null result is intentionally ignored — stale data is preserved
    expect(store.isLoaded).toBe(true)
    expect(store.items).toHaveLength(3)
    expect(store.fullTrip).not.toBeNull()
  })
})

describe('useTripContextStore — clear', () => {
  it('resets all state', async () => {
    const store = useTripContextStore()
    const finder = vi.fn().mockResolvedValue(makeFullTrip())
    await store.loadTrip('japan-2026', finder)

    store.clear()

    expect(store.fullTrip).toBeNull()
    expect(store.isLoaded).toBe(false)
    expect(store.loading).toBe(false)
    expect(store.error).toBeNull()
  })
})

describe('useTripContextStore — itemsByDayId', () => {
  it('groups items by day_id', async () => {
    const store = useTripContextStore()
    const finder = vi.fn().mockResolvedValue(makeFullTrip())
    await store.loadTrip('japan-2026', finder)

    const map = store.itemsByDayId
    expect(map.get('day-1')).toHaveLength(2)
    expect(map.get('day-2')).toHaveLength(1)
    expect(map.get('day-3')).toBeUndefined()
  })

  it('returns empty map when no trip loaded', () => {
    const store = useTripContextStore()
    expect(store.itemsByDayId.size).toBe(0)
  })
})
