import { effectScope, nextTick, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedRoute } from '@/domains/route/models/persisted'
import { waysForStops } from '@/domains/map/utils/way-words'
import {
  buildRouteThreadDataset,
  useRouteLayer,
} from '@/domains/map/composables/use-route-layer'

function makeItem(
  id: string,
  dayId: string,
  lat: number,
  lng: number,
): PersistedItem {
  return {
    id,
    day_id: dayId,
    type: 'activity',
    name: id,
    sort_order: 0,
    location: { name: id, lat, lng },
  }
}

function makeRoute(overrides: Partial<PersistedRoute> = {}): PersistedRoute {
  return {
    id: 'route-1',
    trip_id: 'trip-1',
    from_item_id: 'item-1',
    to_item_id: 'item-2',
    from_day_id: 'day-1',
    to_day_id: 'day-2',
    mode: 'drive',
    mode_override: false,
    distance_m: 1200,
    duration_s: 360,
    geometry: null,
    source: 'haversine',
    cross_day: true,
    stale: false,
    created_at: '2026-04-09T00:00:00.000Z',
    updated_at: '2026-04-09T00:00:00.000Z',
    ...overrides,
  }
}

class MockGeoJSONSource {
  readonly setData = vi.fn()
}

class MockMap {
  readonly sources = new Map<string, MockGeoJSONSource>()
  readonly layers = new Map<string, { id: string }>()
  readonly handlers = new Map<string, (event: unknown) => void>()
  readonly canvas = document.createElement('canvas')

  addSource = vi.fn((id: string) => {
    const source = new MockGeoJSONSource()
    this.sources.set(id, source)
    return source
  })

  getSource(id: string): MockGeoJSONSource | undefined {
    return this.sources.get(id)
  }

  getLayer(id: string): { id: string } | undefined {
    return this.layers.get(id)
  }

  readonly printed: { id: string; type: string; 'source-layer'?: string }[] = []
  readonly below = new Map<string, string | undefined>()

  getStyle() {
    return { layers: this.printed }
  }

  addLayer(layer: { id: string }, beforeId?: string): void {
    this.layers.set(layer.id, layer)
    this.below.set(layer.id, beforeId)
  }

  removeLayer(id: string): void {
    this.layers.delete(id)
  }

  removeSource(id: string): void {
    this.sources.delete(id)
  }

  on(event: string, layerId: string, handler: (event: unknown) => void): void {
    this.handlers.set(`${event}:${layerId}`, handler)
  }

  off(event: string, layerId: string, handler: (event: unknown) => void): void {
    const key = `${event}:${layerId}`
    if (this.handlers.get(key) === handler) {
      this.handlers.delete(key)
    }
  }

  getCanvas(): HTMLCanvasElement {
    return this.canvas
  }

  triggerClick(layerId: string, feature: unknown): void {
    this.handlers.get(`click:${layerId}`)?.({ features: [feature] })
  }
}

describe('buildRouteThreadDataset', () => {
  it('joins places in order only where the route and gap records leave room', () => {
    const first = { ...makeItem('first', 'day', 1, 2), sort_order: 0 }
    const last = { ...makeItem('last', 'day', 3, 4), sort_order: 1 }
    const missing = {
      ...makeItem('missing', 'day', 3, 4),
      sort_order: 2,
      location: undefined,
    }
    const end = { ...makeItem('another', 'day', 5, 6), sort_order: 3 }
    const plan = {
      routes: [],
      days: [],
      gaps: [],
      items: [end, last, first, missing],
      activeDayId: 'day',
    }
    const data = buildRouteThreadDataset(plan)
    expect(data.links.map((link) => link.geometry.coordinates)).toEqual([
      [
        [2, 1],
        [4, 3],
      ],
    ])
    expect(data.tooltipByRouteId.size).toBe(0)
    expect(
      waysForStops(data, plan.items, new Set(['first', 'last'])).get('first'),
    ).toEqual(['Straight line to last'])
    const route = makeRoute({ from_item_id: 'first', to_item_id: 'last' })
    expect(buildRouteThreadDataset({ ...plan, routes: [route] }).links).toEqual(
      [],
    )
    const gap = {
      ...route,
      reason: 'geocoding_failed' as const,
      from_item_name: first.name,
      to_item_name: last.name,
    }
    expect(buildRouteThreadDataset({ ...plan, gaps: [gap] }).links).toEqual([])
  })

  it('names both ends of a way across days, including an older route and a straight line', () => {
    const items = [
      makeItem('item-1', 'day-1', 1, 2),
      makeItem('item-2', 'day-2', 3, 4),
    ]
    const plan = { items, days: [], gaps: [], activeDayId: 'day-2' }
    const data = buildRouteThreadDataset({ ...plan, routes: [makeRoute()] })
    const last = waysForStops(data, items, new Set(['item-2']))
    expect(last.get('item-2')).toEqual([
      'From item-1 · By car · 1.2 km · 6 min · Straight line, not the real way',
    ])
    const older = buildRouteThreadDataset({
      ...plan,
      routes: [makeRoute({ stale: true })],
    })
    expect(
      waysForStops(older, items, new Set(['item-1', 'item-2'])).get('item-1'),
    ).toEqual(['To item-2 · By car · 1.2 km · 6 min · Not up to date'])
  })
  it('shows only the lines of the shown day, or of all days', () => {
    const items = ['day-1', 'day-2', 'day-3'].flatMap((day, index) => [
      { ...makeItem(`${day}-a`, day, index, 1), sort_order: 0 },
      { ...makeItem(`${day}-b`, day, index, 2), sort_order: 1 },
    ])
    const night = makeRoute({
      from_item_id: 'day-1-b',
      to_item_id: 'day-2-a',
    })
    const linesOf = (activeDayId: string | null) => {
      const plan = { routes: [night], gaps: [], days: [], items, activeDayId }
      const { links, features } = buildRouteThreadDataset(plan)
      return [links.length, features.length]
    }
    expect(linesOf(null)).toEqual([3, 1])
    // The way from one day to the next belongs to both.
    expect(linesOf('day-1')).toEqual([1, 1])
    expect(linesOf('day-2')).toEqual([1, 1])
    expect(linesOf('day-3')).toEqual([1, 0])
  })

  it('builds fallback geometry, stale styling flags, and tooltip metadata', () => {
    const days: PersistedDay[] = [
      {
        id: 'day-1',
        trip_id: 'trip-1',
        format_version: '1.0',
        date: '2026-04-09',
        day_number: 1,
        body: '',
      },
      {
        id: 'day-2',
        trip_id: 'trip-1',
        format_version: '1.0',
        date: '2026-04-10',
        day_number: 2,
        body: '',
      },
    ]
    const items = [
      makeItem('item-1', 'day-1', 1, 2),
      makeItem('item-2', 'day-2', 3, 4),
    ]

    const dataset = buildRouteThreadDataset({
      routes: [
        makeRoute(),
        makeRoute({
          id: 'route-2',
          from_item_id: 'item-2',
          to_item_id: 'item-1',
          from_day_id: 'day-2',
          to_day_id: 'day-1',
          geometry: {
            type: 'LineString',
            coordinates: [
              [4, 3],
              [5, 4],
            ],
          },
          stale: true,
        }),
      ],
      gaps: [],
      items,
      days,
      activeDayId: 'day-1',
    })

    expect(dataset.features).toHaveLength(2)
    expect(dataset.features[0].geometry.coordinates).toEqual([
      [2, 1],
      [4, 3],
    ])
    expect(dataset.features[0].properties.layer_kind).toBe('fallback')
    expect(dataset.features[1].properties.layer_kind).toBe('stale')
    expect(dataset.tooltipByRouteId.get('route-1')?.is_fallback).toBe(true)
    expect(dataset.tooltipByRouteId.get('route-2')?.stale).toBe(true)
  })
})

describe('useRouteLayer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('adds GeoJSON-backed layers and emits click payloads', async () => {
    const map = new MockMap()
    const activeDayId = ref<string | null>('day-1')
    const routes = ref<readonly PersistedRoute[]>([
      makeRoute({
        id: 'route-1',
        from_day_id: 'day-1',
        to_day_id: 'day-1',
        geometry: null,
      }),
    ])
    const items = ref<readonly PersistedItem[]>([
      makeItem('item-1', 'day-1', 1, 2),
      makeItem('item-2', 'day-1', 3, 4),
    ])
    const days = ref<readonly PersistedDay[]>([
      {
        id: 'day-1',
        trip_id: 'trip-1',
        format_version: '1.0',
        date: '2026-04-09',
        day_number: 1,
        title: 'Tokyo',
        body: '',
      },
    ])
    const onRouteClick = vi.fn()

    const scope = effectScope()
    let api: ReturnType<typeof useRouteLayer> | null = null

    scope.run(() => {
      api = useRouteLayer({
        map: ref(map as never),
        routes,
        gaps: ref([]),
        items,
        days,
        activeDayId,
        onRouteClick,
      })
    })

    await nextTick()

    expect(api).not.toBeNull()
    expect(map.addSource).toHaveBeenCalledOnce()
    expect(map.layers.size).toBe(6)
    expect(map.getLayer('trkip-route-threads-edge')).toMatchObject({
      type: 'line',
    })
    expect(map.sources.get('trkip-route-threads')?.setData).toHaveBeenCalled()

    map.triggerClick('trkip-route-threads-active-fallback', {
      properties: {
        route_id: 'route-1',
        mode: 'drive',
        distance_m: 1200,
        duration_s: 360,
        from_day_id: 'day-1',
        to_day_id: 'day-1',
        from_item_id: 'item-1',
        to_item_id: 'item-2',
        stale: false,
        cross_day: false,
        has_geometry: false,
        day_label: 'Day 1 · Tokyo',
      },
    })

    expect(onRouteClick).toHaveBeenCalledWith(
      expect.objectContaining({
        route_id: 'route-1',
        is_fallback: true,
        day_label: 'Day 1 · Tokyo',
      }),
    )
    expect(api).not.toBeNull()
    expect(api!.selectedRoute.value).toEqual(
      expect.objectContaining({ route_id: 'route-1' }),
    )

    scope.stop()
  })

  it('draws the route above the roads and below the names of the map', () => {
    const map = new MockMap()
    map.printed.push(
      { id: 'land', type: 'background' },
      { id: 'overview-names', type: 'symbol', 'source-layer': 'place' },
      { id: 'roads', type: 'line', 'source-layer': 'transportation' },
      { id: 'streets', type: 'symbol', 'source-layer': 'transportation_name' },
      { id: 'towns', type: 'symbol', 'source-layer': 'place' },
      { id: 'our-own-pins', type: 'symbol' },
    )
    const scope = effectScope()
    scope.run(() =>
      useRouteLayer({ map: map as never, routes: [], items: [], days: [] }),
    )
    expect(map.below.size).toBeGreaterThan(0)
    expect(new Set(map.below.values())).toEqual(new Set(['streets']))
    scope.stop()
  })
})
