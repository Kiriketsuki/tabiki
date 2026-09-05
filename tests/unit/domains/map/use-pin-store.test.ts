import { describe, expect, it, vi } from 'vitest'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'
import { createPinStore } from '@/domains/map/stores/use-pin-store'

const persistedPins: PersistedPin[] = [
  {
    id: 'pin-1',
    trip_id: 'trip-1',
    source: 'poi',
    day_id: null,
    sort_order: null,
    location: {
      lat: 35.1,
      lng: 139.1,
      name: 'Cached ramen',
    },
    poi_data: {
      fsq_id: 'fsq-cached',
      name: 'Cached ramen',
      categories: [],
      fetched_at: '2026-04-08T00:00:00.000Z',
    },
    created_at: '2026-04-08T00:00:00.000Z',
    updated_at: '2026-04-08T00:00:00.000Z',
  },
  {
    id: 'item-pin',
    trip_id: 'trip-1',
    source: 'itinerary',
    day_id: 'day-1',
    sort_order: 0,
    location: {
      lat: 35.2,
      lng: 139.2,
      name: 'Itinerary stop',
    },
    poi_data: null,
    created_at: '2026-04-08T00:00:00.000Z',
    updated_at: '2026-04-08T00:00:00.000Z',
  },
]

describe('createPinStore', () => {
  it('loads persisted pins and seeds cached enrichment', async () => {
    const pinRepository = {
      findByTripId: vi.fn(() => Promise.resolve(persistedPins)),
      upsert: vi.fn((pin: PersistedPin) => Promise.resolve(pin)),
    }

    const store = createPinStore({
      pinRepository,
      itemRepository: {
        findByDayId: vi.fn(() => Promise.resolve([] as PersistedItem[])),
        create: vi.fn((item: PersistedItem) => Promise.resolve(item)),
      },
      overpassClient: {
        search: vi.fn(),
      } as never,
      poiSource: {
        priority: 1,
        name: 'mock',
        canEnrich: () => true,
        fetchEnrichment: vi.fn(() => Promise.resolve(null)),
      },
    })

    const pins = await store.loadPins('trip-1')

    expect(pinRepository.findByTripId).toHaveBeenCalledWith('trip-1')
    expect(pins).toHaveLength(2)
    expect(store.getPinView('pin-1')?.enrichment?.fsq_id).toBe('fsq-cached')
    expect(store.poiPins.value).toHaveLength(1)
  })

  it('searches POIs and falls back to cached results offline', async () => {
    let online = true
    const pinRepository = {
      findByTripId: vi.fn(() => Promise.resolve(persistedPins)),
      upsert: vi.fn((pin: PersistedPin) => Promise.resolve(pin)),
    }
    const overpassClient = {
      search: vi.fn(() =>
        Promise.resolve([
          {
            id: 'osm:node/55',
            location: {
              lat: 35.3,
              lng: 139.3,
              name: 'Ramen House',
              place_id: 'osm:node/55',
            },
            category: 'restaurant',
            categories: ['restaurant'],
            tags: {},
            source: 'osm',
            matched_by: 'text',
          },
        ]),
      ),
    }
    const poiSource = {
      priority: 1,
      name: 'mock',
      canEnrich: () => true,
      fetchEnrichment: vi.fn((_pin: PersistedPin) =>
        Promise.resolve({
          fsq_id: 'fsq-1',
          name: 'Ramen House',
          categories: [],
          fetched_at: '2026-04-09T00:00:00.000Z',
        }),
      ),
    }

    const store = createPinStore({
      pinRepository,
      itemRepository: {
        findByDayId: vi.fn(() => Promise.resolve([] as PersistedItem[])),
        create: vi.fn((item: PersistedItem) => Promise.resolve(item)),
      },
      overpassClient: overpassClient as never,
      poiSource,
      isOnline: () => online,
      now: () => new Date('2026-04-09T00:00:00.000Z'),
    })

    const onlinePins = await store.searchPois({
      tripId: 'trip-1',
      bbox: [139, 35, 140, 36],
      query: 'ramen',
      categories: ['food'],
      limit: 10,
    })

    expect(onlinePins).toHaveLength(1)
    expect(poiSource.fetchEnrichment).toHaveBeenCalledOnce()

    online = false
    const offlinePins = await store.searchPois({
      tripId: 'trip-1',
      bbox: [139, 35, 140, 36],
      query: 'ramen',
      categories: ['food'],
      limit: 10,
    })

    expect(store.offlineFallbackUsed.value).toBe(true)
    expect(offlinePins).toHaveLength(1)
  })

  it('second search supersedes the first — first result is discarded', async () => {
    const pinRepository = {
      findByTripId: vi.fn(() => Promise.resolve(persistedPins)),
      upsert: vi.fn((pin: PersistedPin) => Promise.resolve(pin)),
    }

    // Resolve controls: first enrichment resolves after second search fires
    let resolveFirst!: (v: null) => void
    let resolveSecond!: (v: null) => void
    const firstEnrichmentDone = new Promise<null>((res) => {
      resolveFirst = res
    })
    const secondEnrichmentDone = new Promise<null>((res) => {
      resolveSecond = res
    })

    let callCount = 0
    const poiSource = {
      priority: 1,
      name: 'mock',
      canEnrich: () => true,
      fetchEnrichment: vi.fn(() => {
        callCount++
        if (callCount === 1) return firstEnrichmentDone
        return secondEnrichmentDone
      }),
    }

    const overpassClient = {
      search: vi.fn(() =>
        Promise.resolve([
          {
            id: 'osm:node/1',
            location: {
              lat: 35.3,
              lng: 139.3,
              name: 'Result',
              place_id: 'osm:node/1',
            },
            category: 'restaurant',
            categories: ['restaurant'],
            tags: {},
            source: 'osm',
            matched_by: 'text',
          },
        ]),
      ),
    }

    const store = createPinStore({
      pinRepository,
      itemRepository: {
        findByDayId: vi.fn(() => Promise.resolve([] as PersistedItem[])),
        create: vi.fn((item: PersistedItem) => Promise.resolve(item)),
      },
      overpassClient: overpassClient as never,
      poiSource,
      isOnline: () => true,
      now: () => new Date('2026-04-09T00:00:00.000Z'),
    })

    // Start first search — it will pause waiting for firstEnrichmentDone
    const firstSearch = store.searchPois({
      tripId: 'trip-1',
      bbox: [139, 35, 140, 36],
      query: 'ramen',
    })

    // Yield to let first search reach the await inside the loop
    await Promise.resolve()
    await Promise.resolve()

    // Start second search before first completes
    const secondSearch = store.searchPois({
      tripId: 'trip-1',
      bbox: [139, 35, 140, 36],
      query: 'sushi',
    })

    // Resolve both enrichments
    resolveFirst(null)
    resolveSecond(null)

    const [firstResult, secondResult] = await Promise.all([
      firstSearch,
      secondSearch,
    ])

    // First search was superseded — it should return [] and NOT write poiPins
    expect(firstResult).toEqual([])
    // Second search should have completed normally
    expect(secondResult).toHaveLength(1)
    // poiPins reflects only the second search's results
    expect(store.poiPins.value).toHaveLength(1)
  })

  it('promotes a selected POI into an itinerary item and persists the pin', async () => {
    const createdItems: PersistedItem[] = []
    const promotedPin: PersistedPin = {
      id: 'poi:trip-1:osm:node/99',
      trip_id: 'trip-1',
      source: 'poi',
      day_id: null,
      sort_order: null,
      location: {
        lat: 35.4,
        lng: 139.4,
        name: 'Promoted ramen',
      },
      poi_data: {
        fsq_id: 'fsq-99',
        name: 'Promoted ramen',
        categories: [{ id: 1, name: 'Restaurant', icon_url: '' }],
        fetched_at: '2026-04-09T00:00:00.000Z',
      },
      created_at: '2026-04-09T00:00:00.000Z',
      updated_at: '2026-04-09T00:00:00.000Z',
    }

    const store = createPinStore({
      pinRepository: {
        findByTripId: vi.fn(() => Promise.resolve([promotedPin])),
        upsert: vi.fn((pin: PersistedPin) => Promise.resolve(pin)),
      },
      itemRepository: {
        findByDayId: vi.fn(() => Promise.resolve([] as PersistedItem[])),
        create: vi.fn((item: PersistedItem) => {
          createdItems.push(item)
          return Promise.resolve(item)
        }),
      },
      overpassClient: {
        search: vi.fn(),
      } as never,
      poiSource: {
        priority: 1,
        name: 'mock',
        canEnrich: () => true,
        fetchEnrichment: vi.fn(() => Promise.resolve(null)),
      },
      now: () => new Date('2026-04-09T00:00:00.000Z'),
    })

    await store.loadPins('trip-1')
    const result = await store.promotePoiToItinerary({
      tripId: 'trip-1',
      dayId: 'day-2',
      pin: promotedPin,
    })

    expect(createdItems).toHaveLength(1)
    expect(createdItems[0].day_id).toBe('day-2')
    expect(result.pin.source).toBe('itinerary')
    expect(store.getPin(promotedPin.id)?.source).toBe('itinerary')
  })
})
