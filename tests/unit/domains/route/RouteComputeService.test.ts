import { describe, expect, it, vi } from 'vitest'
import {
  RouteComputeService,
  type RouteCandidate,
} from '@/domains/route/services/RouteComputeService'
import type { PersistedRoute } from '@/domains/route/models/persisted'

function makeCandidate(
  overrides: Partial<RouteCandidate> = {},
): RouteCandidate {
  return {
    trip_id: 'japan-2026',
    from_day_id: 'day-1',
    to_day_id: 'day-1',
    from_item: {
      id: 'item-1',
      day_id: 'day-1',
      type: 'activity',
      name: 'Tokyo Tower',
      sort_order: 0,
      location: {
        name: 'Tokyo Tower',
        lat: 35.6586,
        lng: 139.7454,
      },
    },
    to_item: {
      id: 'item-2',
      day_id: 'day-1',
      type: 'meal',
      name: 'Lunch at Tsuta',
      sort_order: 1,
      location: {
        name: 'Tsuta',
        lat: 35.6932,
        lng: 139.7044,
      },
    },
    cross_day: false,
    transport_items: [],
    ...overrides,
  }
}

function makeRouteOverride(): PersistedRoute {
  return {
    id: 'japan-2026:item-1:item-2',
    trip_id: 'japan-2026',
    from_item_id: 'item-1',
    to_item_id: 'item-2',
    from_day_id: 'day-1',
    to_day_id: 'day-1',
    mode: 'cycle',
    mode_override: true,
    distance_m: 0,
    duration_s: 0,
    geometry: null,
    source: 'haversine',
    cross_day: false,
    stale: true,
    created_at: '2026-04-01T00:00:00.000Z',
    updated_at: '2026-04-01T00:00:00.000Z',
  }
}

describe('RouteComputeService', () => {
  it('uses ORS geometry when online and the mode is supported', async () => {
    const directions = vi.fn().mockResolvedValue({
      distance_m: 5200,
      duration_s: 900,
      geometry: {
        type: 'LineString',
        coordinates: [
          [139.7454, 35.6586],
          [139.7044, 35.6932],
        ],
      },
    })

    const service = new RouteComputeService({
      ors: {
        directions,
        hasApiKey: true,
      },
      isOnline: () => true,
    })

    const result = await service.computeRoute({
      candidate: makeCandidate(),
    })

    expect(result.kind).toBe('route')
    if (result.kind !== 'route') return
    expect(directions).toHaveBeenCalledOnce()
    expect(result.route.source).toBe('ors')
    expect(result.route.geometry?.type).toBe('LineString')
    expect(result.route.mode).toBe('drive')
  })

  it('falls back to haversine when offline', async () => {
    const directions = vi.fn()
    const service = new RouteComputeService({
      ors: {
        directions,
        hasApiKey: true,
      },
      isOnline: () => false,
    })

    const result = await service.computeRoute({
      candidate: makeCandidate(),
    })

    expect(result.kind).toBe('route')
    if (result.kind !== 'route') return
    expect(directions).not.toHaveBeenCalled()
    expect(result.route.source).toBe('haversine')
    expect(result.route.geometry).toBeNull()
    expect(result.route.distance_m).toBeGreaterThan(5000)
  })

  it('infers transit from a transport item and uses haversine for unsupported ORS modes', async () => {
    const directions = vi.fn()
    const service = new RouteComputeService({
      ors: {
        directions,
        hasApiKey: true,
      },
      isOnline: () => true,
    })

    const result = await service.computeRoute({
      candidate: makeCandidate({
        transport_items: [
          {
            id: 'transport-1',
            day_id: 'day-1',
            type: 'transport',
            name: 'Shinkansen to Kyoto',
            sort_order: 1,
          },
        ],
      }),
    })

    expect(result.kind).toBe('route')
    if (result.kind !== 'route') return
    expect(result.route.mode).toBe('transit')
    expect(result.route.source).toBe('haversine')
    expect(directions).not.toHaveBeenCalled()
  })

  it('preserves a user mode override during recomputation', async () => {
    const directions = vi.fn().mockResolvedValue({
      distance_m: 4800,
      duration_s: 800,
      geometry: {
        type: 'LineString',
        coordinates: [
          [139.7454, 35.6586],
          [139.7044, 35.6932],
        ],
      },
    })
    const service = new RouteComputeService({
      ors: {
        directions,
        hasApiKey: true,
      },
      isOnline: () => true,
    })

    const result = await service.computeRoute({
      candidate: makeCandidate(),
      existingRoute: makeRouteOverride(),
    })

    expect(result.kind).toBe('route')
    if (result.kind !== 'route') return
    expect(result.route.mode).toBe('cycle')
    expect(result.route.mode_override).toBe(true)
    expect(directions).toHaveBeenCalledWith({
      from: { lat: 35.6586, lng: 139.7454 },
      to: { lat: 35.6932, lng: 139.7044 },
      mode: 'cycle',
    })
  })

  it('geocodes missing coordinates and writes them back before computing', async () => {
    const updateLocation = vi.fn().mockImplementation((itemId, location) =>
      Promise.resolve({
        id: itemId,
        day_id: 'day-1',
        type: 'activity',
        name: 'Meiji Shrine',
        sort_order: 0,
        location,
      }),
    )
    const service = new RouteComputeService({
      geocoding: {
        needsGeocoding: vi.fn().mockReturnValue(true),
        hasLocationData: vi.fn().mockReturnValue(true),
        geocodeItem: vi.fn().mockResolvedValue({
          name: 'Meiji Shrine',
          address: '1-1 Yoyogikamizonocho, Shibuya',
          lat: 35.6764,
          lng: 139.6993,
          place_id: 'place:1',
        }),
      },
      itemRepository: {
        updateLocation,
      },
      ors: {
        directions: vi.fn().mockResolvedValue({
          distance_m: 2100,
          duration_s: 1500,
          geometry: {
            type: 'LineString',
            coordinates: [
              [139.6993, 35.6764],
              [139.7044, 35.6932],
            ],
          },
        }),
        hasApiKey: true,
      },
      isOnline: () => true,
    })

    const result = await service.computeRoute({
      candidate: makeCandidate({
        from_item: {
          id: 'item-1',
          day_id: 'day-1',
          type: 'activity',
          name: 'Meiji Shrine',
          sort_order: 0,
          location: {
            name: 'Meiji Shrine',
            address: '1-1 Yoyogikamizonocho, Shibuya',
          },
        },
      }),
    })

    expect(result.kind).toBe('route')
    expect(updateLocation).toHaveBeenCalledOnce()
    expect(result.updated_items).toHaveLength(1)
  })

  it.each([
    { online: true, hasApiKey: false },
    { online: false, hasApiKey: true },
  ])(
    'skips geocoding when online=$online and hasApiKey=$hasApiKey',
    async ({ online, hasApiKey }) => {
      const geocodeItem = vi.fn()
      const service = new RouteComputeService({
        geocoding: {
          needsGeocoding: vi.fn().mockReturnValue(true),
          hasLocationData: vi.fn().mockReturnValue(true),
          geocodeItem,
        },
        isOnline: () => online,
        ors: {
          directions: vi.fn(),
          hasApiKey,
        },
      })

      const result = await service.computeRoute({
        candidate: makeCandidate({
          from_item: {
            id: 'item-1',
            day_id: 'day-1',
            type: 'activity',
            name: 'Meiji Shrine',
            sort_order: 0,
            location: {
              name: 'Meiji Shrine',
              address: '1-1 Yoyogikamizonocho, Shibuya',
            },
          },
        }),
      })

      expect(geocodeItem).not.toHaveBeenCalled()
      expect(result.kind).toBe('gap')
      if (result.kind !== 'gap') return
      expect(result.gap.reason).toBe('missing_from_coordinates')
    },
  )

  it('returns a geocoding gap when coordinates remain unresolved', async () => {
    const service = new RouteComputeService({
      geocoding: {
        needsGeocoding: vi.fn().mockReturnValue(true),
        hasLocationData: vi.fn().mockReturnValue(true),
        geocodeItem: vi.fn().mockResolvedValue(null),
      },
      isOnline: () => true,
      ors: {
        directions: vi.fn(),
        hasApiKey: true,
      },
    })

    const result = await service.computeRoute({
      candidate: makeCandidate({
        from_item: {
          id: 'item-1',
          day_id: 'day-1',
          type: 'activity',
          name: 'Mystery Place',
          sort_order: 0,
          location: {
            name: 'Mystery Place',
            address: 'xyzzy nonexistent',
          },
        },
      }),
    })

    expect(result.kind).toBe('gap')
    if (result.kind !== 'gap') return
    expect(result.gap.reason).toBe('geocoding_failed')
  })
})
