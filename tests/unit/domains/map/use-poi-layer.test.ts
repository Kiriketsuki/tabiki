import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { PersistedPin } from '@/domains/map/models/persisted'
import {
  buildPoiPinCollection,
  usePoiLayer,
} from '@/domains/map/composables/use-poi-layer'

class MockGeoJSONSource {
  readonly setData = vi.fn()
}

class MockMap {
  readonly sources = new Map<string, MockGeoJSONSource>()
  readonly layers = new Map<string, unknown>()
  readonly handlers = new Map<string, (event: unknown) => void>()

  addSource = vi.fn((id: string) => {
    const source = new MockGeoJSONSource()
    this.sources.set(id, source)
    return source
  })

  getSource(id: string): MockGeoJSONSource | undefined {
    return this.sources.get(id)
  }

  getLayer(id: string): unknown {
    return this.layers.get(id)
  }

  addLayer = vi.fn((layer: { id: string }) => {
    this.layers.set(layer.id, layer)
  })

  removeLayer = vi.fn((id: string) => {
    this.layers.delete(id)
  })

  removeSource = vi.fn((id: string) => {
    this.sources.delete(id)
  })

  on(event: string, layerId: string, handler: (event: unknown) => void): void {
    this.handlers.set(`${event}:${layerId}`, handler)
  }

  off(event: string, layerId: string, handler: (event: unknown) => void): void {
    const key = `${event}:${layerId}`
    if (this.handlers.get(key) === handler) {
      this.handlers.delete(key)
    }
  }

  setFeatureState = vi.fn()
  removeFeatureState = vi.fn()

  triggerClick(layerId: string, feature: unknown): void {
    this.handlers.get(`click:${layerId}`)?.({ features: [feature] })
  }
}

const pins: PersistedPin[] = [
  {
    id: 'poi:trip-1:osm:node/1',
    trip_id: 'trip-1',
    source: 'poi',
    day_id: null,
    sort_order: null,
    location: {
      lat: 35.1,
      lng: 139.1,
      name: 'Ramen House',
    },
    poi_data: null,
    created_at: '2026-04-09T00:00:00.000Z',
    updated_at: '2026-04-09T00:00:00.000Z',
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
    created_at: '2026-04-09T00:00:00.000Z',
    updated_at: '2026-04-09T00:00:00.000Z',
  },
]

describe('buildPoiPinCollection', () => {
  it('includes POI and itinerary pins with coordinates', () => {
    const collection = buildPoiPinCollection({
      pins,
      activePinId: null,
    })

    expect(collection.features).toHaveLength(2)
    expect(collection.features[0].properties.name).toBe('Ramen House')
    expect(collection.features[1].properties.source).toBe('itinerary')
  })
})

describe('usePoiLayer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('adds geojson-backed layers and emits selection callbacks', async () => {
    const map = new MockMap() as unknown as MapLibreMap
    const selection = vi.fn()
    const scope = effectScope()

    scope.run(() => {
      usePoiLayer({
        map: ref(map as never),
        pins: ref(pins),
        onSelect: selection,
      })
    })

    await nextTick()

    expect((map as unknown as MockMap).addSource).toHaveBeenCalledOnce()
    expect((map as unknown as MockMap).addLayer).toHaveBeenCalledTimes(2)
    ;(map as unknown as MockMap).triggerClick('trkip-poi-pins-circle', {
      id: 'poi:trip-1:osm:node/1',
      properties: {
        pinId: 'poi:trip-1:osm:node/1',
        name: 'Ramen House',
      },
    })

    expect(selection).toHaveBeenCalledWith(
      expect.objectContaining({
        pin: pins[0],
      }),
    )

    scope.stop()
  })

  it('marks only the chosen place, by day and by night', async () => {
    const map = new MockMap()
    const scope = effectScope()
    const activePinId = ref<string | null>(null)
    scope.run(() => {
      usePoiLayer({ map: ref(map as never), pins: ref(pins), activePinId })
    })
    await nextTick()
    const chosen = () =>
      map.setFeatureState.mock.calls
        .slice(-pins.length)
        .filter(([, state]) => (state as { chosen: boolean }).chosen)
        .map(([feature]) => (feature as { id: string }).id)
    expect(chosen()).toEqual([])

    activePinId.value = pins[0].id
    await nextTick()
    expect(chosen()).toEqual([pins[0].id])
    for (const layer of map.layers.values()) {
      expect(layer).toHaveProperty('metadata.night')
    }
    scope.stop()
  })
})
