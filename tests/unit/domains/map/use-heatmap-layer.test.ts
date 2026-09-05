import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import {
  buildHeatmapCollection,
  type HeatmapBuildResult,
  type HeatmapComputeRequest,
} from '@/domains/map/workers/heatmap.worker'
import {
  useHeatmapLayer,
  type HeatmapWorkerHandle,
} from '@/domains/map/composables/use-heatmap-layer'

class FakeGeoJSONSource {
  data: unknown

  constructor(data: unknown) {
    this.data = data
  }

  setData = vi.fn((data: unknown) => {
    this.data = data
  })
}

class FakeMap {
  readonly sources = new Map<string, FakeGeoJSONSource>()
  readonly layers = new Set<string>()

  readonly addSource = vi.fn((id: string, spec: { data: unknown }) => {
    this.sources.set(id, new FakeGeoJSONSource(spec.data))
  })

  readonly getSource = vi.fn((id: string) => this.sources.get(id))
  readonly getLayer = vi.fn((id: string) =>
    this.layers.has(id) ? { id } : undefined,
  )
  readonly addLayer = vi.fn((layer: { id: string }) => {
    this.layers.add(layer.id)
  })
  readonly removeLayer = vi.fn((id: string) => {
    this.layers.delete(id)
  })
  readonly removeSource = vi.fn((id: string) => {
    this.sources.delete(id)
  })
  readonly setLayoutProperty = vi.fn()
}

class FakeWorker implements HeatmapWorkerHandle {
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null

  readonly messages: HeatmapComputeRequest[] = []
  readonly postMessage = vi.fn((message: HeatmapComputeRequest) => {
    this.messages.push(message)
  })
  readonly terminate = vi.fn()

  respond(result: HeatmapBuildResult): void {
    const latest = this.messages.at(-1)
    if (!latest) return

    this.onmessage?.({
      data: {
        type: 'result',
        requestId: latest.requestId,
        result,
      },
    } as MessageEvent)
  }
}

const days: PersistedDay[] = [
  {
    id: 'day-1',
    trip_id: 'trip-1',
    format_version: '1.0',
    date: '2026-04-01',
    day_number: 1,
    title: 'Tokyo',
    body: '',
  },
  {
    id: 'day-2',
    trip_id: 'trip-1',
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
    sort_order: 0,
    location: {
      name: 'Senso-ji Temple',
      lat: 35.7148,
      lng: 139.7967,
    },
  },
  {
    id: 'item-2',
    day_id: 'day-2',
    type: 'activity',
    name: 'Fushimi Inari',
    sort_order: 1,
    location: {
      name: 'Fushimi Inari Taisha',
      lat: 34.9671,
      lng: 135.7727,
    },
  },
]

const poiPins: PersistedPin[] = [
  {
    id: 'poi-1',
    trip_id: 'trip-1',
    source: 'poi',
    day_id: null,
    sort_order: null,
    location: {
      lat: 35.7148,
      lng: 139.7967,
      name: 'Temple Cafe',
    },
    poi_data: null,
    created_at: '2026-04-09T00:00:00.000Z',
    updated_at: '2026-04-09T00:00:00.000Z',
  },
]

describe('buildHeatmapCollection', () => {
  it('filters coverage mode by the active day', () => {
    const result = buildHeatmapCollection({
      mode: 'coverage',
      items,
      poiPins: [],
      days,
      activeDayId: 'day-1',
      cellSizeMeters: 1_000,
      kernelRadiusMeters: 2_000,
    })

    expect(result.summary.mode).toBe('coverage')
    expect(result.summary.coverageCount).toBe(1)
    expect(result.summary.pointCount).toBeGreaterThan(0)
    expect(
      result.dataset.features.every(
        (feature) => feature.properties.mode === 'coverage',
      ),
    ).toBe(true)
    expect(
      result.dataset.features.every(
        (feature) => feature.properties.dayId === 'day-1',
      ),
    ).toBe(true)
  })

  it('subtracts itinerary coverage from discovery heatmap cells', () => {
    const result = buildHeatmapCollection({
      mode: 'discovery',
      items: [items[0]],
      poiPins: [poiPins[0]],
      days,
      activeDayId: 'day-1',
      cellSizeMeters: 1_000,
      kernelRadiusMeters: 2_000,
    })

    expect(result.summary.mode).toBe('discovery')
    expect(result.summary.poiCount).toBe(1)
    expect(result.summary.coverageCount).toBe(1)
    expect(result.summary.pointCount).toBe(0)
  })
})
describe('useHeatmapLayer', () => {
  let scope: ReturnType<typeof effectScope>

  beforeEach(() => {
    scope = effectScope()
  })

  afterEach(() => {
    scope.stop()
  })

  it('computes heatmap data in a worker and syncs the map source', async () => {
    const map = new FakeMap() as unknown as MapLibreMap
    const worker = new FakeWorker()
    const mode = ref<'coverage' | 'discovery'>('coverage')
    const activeDayId = ref<string | null>('day-1')

    let api: ReturnType<typeof useHeatmapLayer> | null = null
    scope.run(() => {
      api = useHeatmapLayer({
        map: ref(map as never),
        items: ref(items),
        poiPins: ref(poiPins),
        days: ref(days),
        mode,
        activeDayId,
        workerFactory: () => worker,
      })
    })

    await nextTick()

    expect(worker.postMessage).toHaveBeenCalledOnce()
    expect(worker.messages[0]).toMatchObject({
      type: 'compute',
      payload: {
        mode: 'coverage',
        activeDayId: 'day-1',
      },
    })

    const result = buildHeatmapCollection({
      mode: 'coverage',
      items,
      poiPins,
      days,
      activeDayId: 'day-1',
    })
    worker.respond(result)

    await nextTick()

    expect(api).not.toBeNull()
    expect(api!.status.value).toBe('ready')
    expect(api!.collection.value).toEqual(result.dataset)
    expect(api!.summary.value).toEqual(result.summary)
    expect((map as unknown as FakeMap).addSource).toHaveBeenCalledOnce()
    expect((map as unknown as FakeMap).addLayer).toHaveBeenCalledOnce()
    expect((map as unknown as FakeMap).setLayoutProperty).toHaveBeenCalledWith(
      'trkip-heatmap-layer',
      'visibility',
      'visible',
    )

    scope.stop()
  })
})
