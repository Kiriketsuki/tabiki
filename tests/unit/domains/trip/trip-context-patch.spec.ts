import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import type { PersistedTrip } from '@/domains/trip/models/persisted'
import type { FullTrip } from '@/domains/trip/models/persisted'

function makeTrip(overrides: Partial<PersistedTrip> = {}): PersistedTrip {
  return {
    id: 'japan-2026',
    slug: 'japan-2026',
    format_version: '1',
    name: 'Japan 2026',
    start_date: '2026-06-01',
    end_date: '2026-06-10',
    home_currency: 'USD',
    status: 'planning',
    body: '',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

function makeFullTrip(tripOverrides: Partial<PersistedTrip> = {}): FullTrip {
  return {
    trip: makeTrip(tripOverrides),
    destinations: [],
    days: [],
    items: [],
    tags: [],
  }
}

describe('trip-context-store > patchTrip', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('updates the trip name via patchTrip', async () => {
    const store = useTripContextStore()
    const full = makeFullTrip()
    await store.loadTrip('japan-2026', () => Promise.resolve(full))

    const updateFn = vi.fn((entity: PersistedTrip) => Promise.resolve(entity))

    await store.patchTrip({ name: 'Japan Updated' }, updateFn)

    expect(updateFn).toHaveBeenCalledOnce()
    expect(store.trip?.name).toBe('Japan Updated')
    expect(store.trip?.start_date).toBe('2026-06-01')
  })

  it('updates start_date and end_date via patchTrip', async () => {
    const store = useTripContextStore()
    const full = makeFullTrip()
    await store.loadTrip('japan-2026', () => Promise.resolve(full))

    const updateFn = vi.fn((entity: PersistedTrip) => Promise.resolve(entity))

    await store.patchTrip(
      { start_date: '2026-07-01', end_date: '2026-07-15' },
      updateFn,
    )

    expect(store.trip?.start_date).toBe('2026-07-01')
    expect(store.trip?.end_date).toBe('2026-07-15')
    expect(store.trip?.name).toBe('Japan 2026')
  })

  it('does nothing when fullTrip is null', async () => {
    const store = useTripContextStore()
    const updateFn = vi.fn()

    await store.patchTrip({ name: 'No-op' }, updateFn)

    expect(updateFn).not.toHaveBeenCalled()
    expect(store.trip).toBeNull()
  })

  it('sets error and re-throws when updateFn throws', async () => {
    const store = useTripContextStore()
    const full = makeFullTrip()
    await store.loadTrip('japan-2026', () => Promise.resolve(full))

    const updateFn = vi.fn(() => Promise.reject(new Error('DB write failed')))

    await expect(store.patchTrip({ name: 'Fail' }, updateFn)).rejects.toThrow(
      'DB write failed',
    )

    expect(store.error).toBe('Tabiki could not save the trip. Try again.')
    // Trip should remain unchanged on failure
    expect(store.trip?.name).toBe('Japan 2026')
  })

  it('clears stale error before executing', async () => {
    const store = useTripContextStore()
    const full = makeFullTrip()
    await store.loadTrip('japan-2026', () => Promise.resolve(full))

    // First call fails
    const failFn = vi.fn(() => Promise.reject(new Error('First failure')))
    await expect(store.patchTrip({ name: 'Fail' }, failFn)).rejects.toThrow()
    expect(store.error).not.toBeNull()

    // Second call succeeds — stale error should be cleared
    const successFn = vi.fn((entity: PersistedTrip) => Promise.resolve(entity))
    await store.patchTrip({ name: 'Recovered' }, successFn)

    expect(store.error).toBeNull()
    expect(store.trip?.name).toBe('Recovered')
  })

  it('preserves other FullTrip fields (destinations, days, etc.)', async () => {
    const store = useTripContextStore()
    const full: FullTrip = {
      ...makeFullTrip(),
      destinations: [
        {
          id: 'd1',
          trip_id: 'japan-2026',
          name: 'Tokyo',
          lat: 35.6,
          lng: 139.7,
          sort_order: 0,
        },
      ],
      tags: ['asia', 'summer'],
    }
    await store.loadTrip('japan-2026', () => Promise.resolve(full))

    const updateFn = vi.fn((entity: PersistedTrip) => Promise.resolve(entity))
    await store.patchTrip({ name: 'Updated' }, updateFn)

    expect(store.trip?.name).toBe('Updated')
    expect(store.destinations).toHaveLength(1)
    expect(store.destinations[0].name).toBe('Tokyo')
    expect(store.tags).toEqual(['asia', 'summer'])
  })
})
