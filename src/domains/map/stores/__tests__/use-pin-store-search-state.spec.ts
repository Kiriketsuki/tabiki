/**
 * SearchState transitions in the pin store factory.
 *
 * The store exposes `hasSearched`, `lastSearchState`, and `clearPoiSearch()`
 * which together form a tiny state machine:
 *
 *   idle → loading → results | empty | error
 *         ↑                                 │
 *         └── clearPoiSearch() ─────────────┘
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  createPinStore,
  type PinStoreDependencies,
  type PinStoreApi,
} from '../use-pin-store'
import type { PersistedPin } from '@/domains/map/models/persisted'
import type { MapPinCandidate } from '@/domains/map/services/OverpassClient'

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeFakePin(
  id: string,
  source: 'poi' | 'itinerary' = 'poi',
): PersistedPin {
  return {
    id,
    trip_id: 'trip-1',
    source,
    day_id: null,
    sort_order: null,
    location: { name: `Place ${id}`, lat: 35.68, lng: 139.76 },
    poi_data: null,
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
  }
}

function makeCandidate(
  overrides: Partial<MapPinCandidate> = {},
): MapPinCandidate {
  return {
    id: 'osm:node/12345',
    location: {
      name: 'Ramen Shop',
      lat: 35.68,
      lng: 139.76,
      address: '1-1 Shibuya',
      place_id: 'osm:node/12345',
    },
    category: 'restaurant',
    categories: ['restaurant'],
    tags: {},
    source: 'osm',
    matched_by: 'text',
    ...overrides,
  }
}

function makeTestDeps(
  overrides: Partial<PinStoreDependencies> = {},
): PinStoreDependencies {
  return {
    db: null,
    pinRepository: {
      findByTripId: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockImplementation((pin) => Promise.resolve(pin)),
    },
    itemRepository: {
      findByDayId: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockImplementation((item) => Promise.resolve(item)),
    },
    overpassClient: {
      search: vi.fn().mockResolvedValue([]),
    } as unknown as PinStoreDependencies['overpassClient'],
    poiSource: {
      fetchEnrichment: vi.fn().mockResolvedValue(null),
    } as unknown as PinStoreDependencies['poiSource'],
    isOnline: () => true,
    now: () => new Date('2025-06-01T00:00:00Z'),
    ...overrides,
  }
}

const SEARCH_PARAMS = {
  tripId: 'trip-1',
  bbox: [139.6, 35.6, 139.8, 35.8] as [number, number, number, number],
  query: 'ramen',
  categories: ['restaurant'],
  limit: 20,
} as const

// ── Tests ────────────────────────────────────────────────────────────────────

describe('SearchState transitions', () => {
  let store: PinStoreApi

  beforeEach(() => {
    store = createPinStore(makeTestDeps())
  })

  it('initial state is idle with hasSearched=false', () => {
    expect(store.hasSearched.value).toBe(false)
    expect(store.lastSearchState.value).toBe('idle')
  })

  it('searchPois sets loading state', async () => {
    let resolveSearch!: (value: MapPinCandidate[]) => void
    const searchPromise = new Promise<MapPinCandidate[]>((resolve) => {
      resolveSearch = resolve
    })

    const deps = makeTestDeps({
      overpassClient: {
        search: vi.fn().mockReturnValue(searchPromise),
      } as unknown as PinStoreDependencies['overpassClient'],
    })

    store = createPinStore(deps)

    const resultPromise = store.searchPois(SEARCH_PARAMS)

    // Let loadPins microtask resolve first (findByTripId returns [])
    await vi.waitFor(() => {
      expect(store.hasSearched.value).toBe(true)
    })

    expect(store.lastSearchState.value).toBe('loading')
    expect(store.searching.value).toBe(true)

    // Clean up — resolve the pending search
    resolveSearch([])
    await resultPromise
  })

  it('searchPois transitions to results when pins found', async () => {
    const deps = makeTestDeps({
      overpassClient: {
        search: vi.fn().mockResolvedValue([makeCandidate()]),
      } as unknown as PinStoreDependencies['overpassClient'],
    })

    store = createPinStore(deps)
    await store.searchPois(SEARCH_PARAMS)

    expect(store.lastSearchState.value).toBe('results')
  })

  it('searchPois transitions to empty when no pins', async () => {
    const deps = makeTestDeps({
      overpassClient: {
        search: vi.fn().mockResolvedValue([]),
      } as unknown as PinStoreDependencies['overpassClient'],
    })

    store = createPinStore(deps)
    await store.searchPois(SEARCH_PARAMS)

    expect(store.lastSearchState.value).toBe('empty')
  })

  it('searchPois transitions to error on failure', async () => {
    const deps = makeTestDeps({
      overpassClient: {
        search: vi.fn().mockRejectedValue(new Error('Network failure')),
      } as unknown as PinStoreDependencies['overpassClient'],
    })

    store = createPinStore(deps)
    await store.searchPois(SEARCH_PARAMS)

    expect(store.lastSearchState.value).toBe('error')
  })

  it('clearPoiSearch resets to idle', async () => {
    const deps = makeTestDeps({
      overpassClient: {
        search: vi.fn().mockResolvedValue([makeCandidate()]),
      } as unknown as PinStoreDependencies['overpassClient'],
    })

    store = createPinStore(deps)
    await store.searchPois(SEARCH_PARAMS)
    expect(store.lastSearchState.value).toBe('results')

    store.clearPoiSearch()

    expect(store.hasSearched.value).toBe(false)
    expect(store.lastSearchState.value).toBe('idle')
    expect(store.poiPins.value).toEqual([])
  })

  it('offline fallback sets results or empty', async () => {
    const poiPins = [makeFakePin('poi-1', 'poi'), makeFakePin('poi-2', 'poi')]
    const deps = makeTestDeps({
      isOnline: () => false,
      pinRepository: {
        findByTripId: vi.fn().mockResolvedValue(poiPins),
        upsert: vi.fn().mockImplementation((pin) => Promise.resolve(pin)),
      },
    })

    store = createPinStore(deps)
    await store.searchPois(SEARCH_PARAMS)

    expect(store.lastSearchState.value).toBe('results')
    expect(store.offlineFallbackUsed.value).toBe(true)
  })
})
