import { describe, it, expect, vi } from 'vitest'
/* eslint-disable @typescript-eslint/unbound-method -- destructured composable functions, not class methods */
import { reactive } from 'vue'
import {
  usePoiSearch,
  type PoiSearchSubmission,
  type UsePoiSearchOptions,
} from '../use-poi-search'
import type { OverpassBbox } from '@/domains/map/services/OverpassClient'
import type { PersistedPin } from '@/domains/map/models/persisted'

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

const AREA = { south: 35.6, west: 139.6, north: 35.8, east: 139.8 }

function makeFakePin(id: string): PersistedPin {
  return {
    id,
    trip_id: 'trip-123',
    source: 'poi',
    day_id: null,
    sort_order: null,
    location: {
      name: `Place ${id}`,
      lat: 35.68,
      lng: 139.76,
    },
    poi_data: null,
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
  }
}

/**
 * Creates a mock pin store wrapped in `reactive()` to replicate Pinia's
 * auto-unwrapping behaviour.  Mutate properties directly (e.g.
 * `store.searching = true`) — Vue's reactive proxy will trigger updates
 * in any computed that reads the property.
 */
function makeMockPinStore(overrides: Record<string, unknown> = {}) {
  return reactive({
    poiPins: [] as readonly PersistedPin[],
    searching: false,
    error: null as string | null,
    hasSearched: false,
    searchPois: vi.fn().mockResolvedValue([]),
    clearPoiSearch: vi.fn(),
    reportSearchError: vi.fn(),
    ...overrides,
  })
}

function makeOptions(storeOverrides?: Record<string, unknown>) {
  const store = makeMockPinStore(storeOverrides)
  return {
    store,
    options: {
      pinStore: store as unknown as UsePoiSearchOptions['pinStore'],
      tripId: () => 'trip-123' as string | null,
      getBbox: (): OverpassBbox | null => AREA,
      resolveCategories: (cat: string) => (cat === 'all' ? [] : [cat]),
    } satisfies UsePoiSearchOptions,
  }
}

const DEFAULT_SUBMISSION: PoiSearchSubmission = {
  query: 'ramen',
  category: 'restaurant',
}

/* ------------------------------------------------------------------ */
/*  Tests                                                             */
/* ------------------------------------------------------------------ */

describe('usePoiSearch', () => {
  /* ---- reactive state ------------------------------------------- */

  it('exposes reactive results from pin store', () => {
    const { store, options } = makeOptions()
    const { results } = usePoiSearch(options)

    expect(results.value).toEqual([])

    const pin = makeFakePin('p1')
    store.poiPins = [pin]

    expect(results.value).toEqual([pin])
  })

  it('exposes loading state from pin store', () => {
    const { store, options } = makeOptions()
    const { loading } = usePoiSearch(options)

    expect(loading.value).toBe(false)

    store.searching = true

    expect(loading.value).toBe(true)
  })

  it('exposes error state from pin store', () => {
    const { store, options } = makeOptions()
    const { error } = usePoiSearch(options)

    expect(error.value).toBeNull()

    store.error = 'Network error'

    expect(error.value).toBe('Network error')
  })

  it('exposes hasSearched state from pin store', () => {
    const { store, options } = makeOptions()
    const { hasSearched } = usePoiSearch(options)

    expect(hasSearched.value).toBe(false)

    store.hasSearched = true

    expect(hasSearched.value).toBe(true)
  })

  /* ---- run() ---------------------------------------------------- */

  it('run() calls pinStore.searchPois with correct params', async () => {
    const { store, options } = makeOptions()
    const { run } = usePoiSearch(options)

    await run(DEFAULT_SUBMISSION)

    expect(store.searchPois).toHaveBeenCalledOnce()
    expect(store.searchPois).toHaveBeenCalledWith({
      tripId: 'trip-123',
      bbox: AREA,
      query: 'ramen',
      categories: ['restaurant'],
      limit: 20,
    })
  })

  it('run() resolves "all" category to empty array', async () => {
    const { store, options } = makeOptions()
    const { run } = usePoiSearch(options)

    await run({ ...DEFAULT_SUBMISSION, category: 'all' })

    expect(store.searchPois).toHaveBeenCalledWith(
      expect.objectContaining({ categories: [] }),
    )
  })

  it('run() returns the pins from searchPois', async () => {
    const pins = [makeFakePin('p1'), makeFakePin('p2')]
    const { options } = makeOptions({
      searchPois: vi.fn().mockResolvedValue(pins),
    })
    const { run } = usePoiSearch(options)

    const result = await run(DEFAULT_SUBMISSION)

    expect(result).toEqual(pins)
  })

  it('run() returns empty array when tripId is null', async () => {
    const { store, options } = makeOptions()
    options.tripId = () => null
    const { run } = usePoiSearch(options)

    const result = await run(DEFAULT_SUBMISSION)

    expect(result).toEqual([])
    expect(store.searchPois).not.toHaveBeenCalled()
  })

  it('run() returns empty array and reports search error when bbox is null', async () => {
    const { store, options } = makeOptions()
    options.getBbox = () => null
    const { run } = usePoiSearch(options)

    const result = await run(DEFAULT_SUBMISSION)

    expect(result).toEqual([])
    expect(store.searchPois).not.toHaveBeenCalled()
    expect(store.reportSearchError).toHaveBeenCalledWith(
      'Map not ready — try again',
    )
  })

  it('run() propagates searchPois error', async () => {
    const searchError = new Error('Overpass API timeout')
    const { options } = makeOptions({
      searchPois: vi.fn().mockRejectedValue(searchError),
    })
    const { run } = usePoiSearch(options)

    await expect(run(DEFAULT_SUBMISSION)).rejects.toThrow(
      'Overpass API timeout',
    )
  })

  /* ---- clear() -------------------------------------------------- */

  it('clear() calls pinStore.clearPoiSearch', () => {
    const { store, options } = makeOptions()
    const { clear } = usePoiSearch(options)

    clear()

    expect(store.clearPoiSearch).toHaveBeenCalledOnce()
  })
})
