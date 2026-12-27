import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import {
  useMarkerLayer,
  buildMarkerCollection,
} from '@/domains/map/composables/use-marker-layer'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { Map as MapLibreMap } from 'maplibre-gl'

class FakeGeoJSONSource {
  data: unknown

  constructor(data: unknown) {
    this.data = data
  }

  setData = vi.fn((data: unknown) => {
    this.data = data
  })

  getClusterExpansionZoom = vi.fn(() => Promise.resolve(12))
}

class FakeMap {
  private readonly sources = new Map<string, FakeGeoJSONSource>()
  private readonly layers = new Set<string>()
  private readonly handlers = new Map<string, Array<(event: unknown) => void>>()

  readonly addSource = vi.fn((id: string, spec: { data: unknown }) => {
    this.sources.set(id, new FakeGeoJSONSource(spec.data))
  })

  readonly addLayer = vi.fn((layer: { id: string }) => {
    this.layers.add(layer.id)
  })

  readonly removeLayer = vi.fn((id: string) => {
    this.layers.delete(id)
  })

  readonly removeSource = vi.fn((id: string) => {
    this.sources.delete(id)
  })

  readonly getSource = vi.fn((id: string) => this.sources.get(id))
  readonly getLayer = vi.fn((id: string) =>
    this.layers.has(id) ? { id } : undefined,
  )
  readonly easeTo = vi.fn()
  readonly setFeatureState = vi.fn()
  readonly removeFeatureState = vi.fn()
  readonly off = vi.fn(
    (event: string, layerId: string, handler: (event: unknown) => void) => {
      const key = `${event}:${layerId}`
      const current = this.handlers.get(key) ?? []
      this.handlers.set(
        key,
        current.filter((candidate) => candidate !== handler),
      )
    },
  )
  readonly on = vi.fn(
    (event: string, layerId: string, handler: (event: unknown) => void) => {
      const key = `${event}:${layerId}`
      const current = this.handlers.get(key) ?? []
      this.handlers.set(key, [...current, handler])
    },
  )

  trigger(event: string, layerId: string, payload: unknown): void {
    for (const handler of this.handlers.get(`${event}:${layerId}`) ?? []) {
      handler(payload)
    }
  }
}

const days: PersistedDay[] = [
  {
    id: 'day-1',
    trip_id: 'japan-2026',
    format_version: '1.0',
    date: '2026-04-01',
    day_number: 1,
    title: 'Tokyo',
    body: '',
  },
  {
    id: 'day-2',
    trip_id: 'japan-2026',
    format_version: '1.0',
    date: '2026-04-02',
    day_number: 2,
    title: 'Kyoto',
    body: '',
  },
]

const items: PersistedItem[] = [
  {
    id: 'item-1',
    day_id: 'day-1',
    type: 'activity',
    name: 'Senso-ji',
    category: 'sightseeing',
    sort_order: 0,
    location: {
      name: 'Senso-ji Temple',
      address: '2-3-1 Asakusa',
      lat: 35.7148,
      lng: 139.7967,
    },
  },
  {
    id: 'item-2',
    day_id: 'day-2',
    type: 'meal',
    name: 'Nishiki Market Lunch',
    category: 'food',
    sort_order: 1,
    location: {
      name: 'Nishiki Market',
      address: 'Nakagyo Ward, Kyoto',
      lat: 35.0049,
      lng: 135.7667,
      place_id: 'place-1',
    },
  },
]

describe('buildMarkerCollection', () => {
  it('includes only coordinate-bearing itinerary items', () => {
    const collection = buildMarkerCollection({
      items: [
        ...items,
        {
          id: 'item-3',
          day_id: 'day-2',
          type: 'stay',
          name: 'No coordinates',
          sort_order: 2,
        },
        {
          id: 'item-4',
          day_id: 'day-2',
          type: 'stay',
          name: 'In the ocean',
          sort_order: 3,
          location: { name: 'Hotel', lat: 0, lng: 0 },
        },
      ],
      days,
      activeDayId: null,
    })

    expect(collection.features).toHaveLength(2)
    expect(collection.features[0].properties.dayLabel).toBe('Day 1 · Tokyo')
  })
})

describe('useMarkerLayer', () => {
  let scope: ReturnType<typeof effectScope>

  beforeEach(() => {
    scope = effectScope()
  })

  afterEach(() => {
    scope.stop()
  })

  it('registers clustered layers and highlights the active day', async () => {
    const map = new FakeMap() as unknown as MapLibreMap
    const selection = vi.fn()

    scope.run(() => {
      useMarkerLayer({
        map,
        items,
        days,
        activeDayId: 'day-1',
        onSelect: selection,
      })
    })

    await nextTick()

    expect((map as unknown as FakeMap).addSource).toHaveBeenCalledOnce()
    expect((map as unknown as FakeMap).addLayer).toHaveBeenCalledTimes(3)
    expect((map as unknown as FakeMap).setFeatureState).toHaveBeenCalled()

    const highlighted = (
      map as unknown as FakeMap
    ).setFeatureState.mock.calls.filter(
      ([target, state]) => target.id === 'item-1' && state.active === true,
    )
    const dimmed = (
      map as unknown as FakeMap
    ).setFeatureState.mock.calls.filter(
      ([target, state]) => target.id === 'item-2' && state.active === false,
    )

    expect(highlighted.length).toBeGreaterThan(0)
    expect(dimmed.length).toBeGreaterThan(0)
  })

  it('emits selection callbacks for unclustered pin clicks', async () => {
    const map = new FakeMap() as unknown as MapLibreMap
    const selection = vi.fn()

    scope.run(() => {
      useMarkerLayer({
        map,
        items,
        days,
        activeDayId: null,
        onSelect: selection,
      })
    })

    await nextTick()
    ;(map as unknown as FakeMap).trigger('click', 'itinerary-markers-pin', {
      features: [{ id: 'item-2' }],
    })

    expect(selection).toHaveBeenCalledWith({
      item: items[1],
      day: days[1],
    })
  })
})
