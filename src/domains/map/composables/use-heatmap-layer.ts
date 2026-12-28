import { logger } from '@/shared/logger'
import {
  computed,
  onScopeDispose,
  ref,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type Ref,
} from 'vue'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import type { FeatureCollection, Point } from 'geojson'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import {
  buildHeatmapCollection,
  type HeatmapBuildResult,
  type HeatmapComputePayload,
  type HeatmapFeatureProperties,
  type HeatmapMode,
  type HeatmapSummary,
  type HeatmapWorkerMessage,
} from '@/domains/map/workers/heatmap.worker'
import { drawable } from '@/domains/map/utils/drawing-memory'

export interface HeatmapLayerOptions {
  readonly map: MaybeRefOrGetter<MapLibreMap | null | undefined>
  readonly items: MaybeRefOrGetter<readonly PersistedItem[]>
  readonly poiPins: MaybeRefOrGetter<readonly PersistedPin[]>
  readonly days: MaybeRefOrGetter<readonly PersistedDay[]>
  readonly mode: MaybeRefOrGetter<HeatmapMode>
  readonly activeDayId?: MaybeRefOrGetter<string | null | undefined>
  readonly enabled?: MaybeRefOrGetter<boolean>
  readonly sourceId?: string
  readonly layerId?: string
  readonly cellSizeMeters?: MaybeRefOrGetter<number | undefined>
  readonly kernelRadiusMeters?: MaybeRefOrGetter<number | undefined>
  readonly workerFactory?: () => HeatmapWorkerHandle | null
  readonly onUpdate?: (result: HeatmapBuildResult) => void
}

export interface HeatmapWorkerHandle {
  onmessage: ((event: MessageEvent<HeatmapWorkerMessage>) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
  postMessage(message: HeatmapWorkerMessage): void
  terminate(): void
}

export interface HeatmapLayerApi {
  readonly collection: Ref<FeatureCollection<Point, HeatmapFeatureProperties>>
  readonly summary: Ref<HeatmapSummary | null>
  readonly status: Ref<'idle' | 'computing' | 'ready' | 'error'>
  readonly error: Ref<string | null>
  refresh(): void
  stop(): void
}

export const HEATMAP_SOURCE_ID = 'trkip-heatmap'
export const HEATMAP_LAYER_ID = 'trkip-heatmap-layer'

const HEATMAP_EMPTY_COLLECTION: FeatureCollection<
  Point,
  HeatmapFeatureProperties
> = {
  type: 'FeatureCollection',
  features: [],
}

const HEATMAP_LAYER_PAINT = {
  'heatmap-weight': ['interpolate', ['linear'], ['get', 'weight'], 0, 0, 1, 1],
  'heatmap-intensity': [
    'interpolate',
    ['linear'],
    ['zoom'],
    0,
    0.75,
    8,
    1.1,
    13,
    1.7,
  ],
  'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 0, 10, 9, 18, 13, 34],
  'heatmap-opacity': 0.85,
  'heatmap-color': [
    'interpolate',
    ['linear'],
    ['heatmap-density'],
    0,
    'rgba(15, 23, 42, 0)',
    0.25,
    'rgba(56, 189, 248, 0.35)',
    0.5,
    'rgba(34, 197, 94, 0.55)',
    0.75,
    'rgba(249, 115, 22, 0.78)',
    1,
    'rgba(239, 68, 68, 0.92)',
  ],
} as const

type HeatmapMap = MapLibreMap & {
  getSource(sourceId: string): GeoJSONSource | undefined
  getLayer(layerId: string): undefined | object
  addSource(sourceId: string, source: never): void
  addLayer(layer: never): void
  removeSource(sourceId: string): void
  removeLayer(layerId: string): void
  setLayoutProperty?(layerId: string, name: string, value: string): void
}

type HeatmapSource = GeoJSONSource & {
  setData(data: FeatureCollection<Point, HeatmapFeatureProperties>): void
}

function isHeatmapSource(source: unknown): source is HeatmapSource {
  return Boolean(source && typeof source === 'object' && 'setData' in source)
}

function buildRequestPayload(
  options: HeatmapLayerOptions,
): HeatmapComputePayload {
  return {
    mode: toValue(options.mode),
    items: toValue(options.items),
    poiPins: toValue(options.poiPins),
    days: toValue(options.days),
    activeDayId: toValue(options.activeDayId ?? null) ?? null,
    cellSizeMeters: toValue(options.cellSizeMeters ?? null) ?? undefined,
    kernelRadiusMeters:
      toValue(options.kernelRadiusMeters ?? null) ?? undefined,
  }
}

function createWorkerHandle(
  factory?: HeatmapLayerOptions['workerFactory'],
): HeatmapWorkerHandle | null {
  if (factory) {
    return factory()
  }

  if (typeof Worker === 'undefined') {
    return null
  }

  try {
    return new Worker(
      new URL('../workers/heatmap.worker.ts', import.meta.url),
      { type: 'module' },
    ) as unknown as HeatmapWorkerHandle
  } catch {
    return null
  }
}

function makeHeatmapLayerConfig(
  layerId: string,
  sourceId: string,
  enabled: boolean,
) {
  return {
    id: layerId,
    type: 'heatmap',
    source: sourceId,
    layout: {
      visibility: enabled ? 'visible' : 'none',
    },
    paint: HEATMAP_LAYER_PAINT,
  } as const
}

function syncMap(
  map: HeatmapMap | null,
  sourceId: string,
  layerId: string,
  enabled: boolean,
  collection: FeatureCollection<Point, HeatmapFeatureProperties>,
): void {
  if (!map || !drawable(map)) return

  const existing = map.getSource(sourceId)
  if (isHeatmapSource(existing)) {
    existing.setData(collection)
  } else {
    if (existing) {
      if (map.getLayer(layerId)) {
        map.removeLayer(layerId)
      }
      map.removeSource(sourceId)
    }

    map.addSource(sourceId, {
      type: 'geojson',
      data: collection,
    } as never)

    map.addLayer(makeHeatmapLayerConfig(layerId, sourceId, enabled) as never)
  }

  map.setLayoutProperty?.(layerId, 'visibility', enabled ? 'visible' : 'none')
}

function removeMapArtifacts(
  map: HeatmapMap | null,
  sourceId: string,
  layerId: string,
): void {
  if (!map || !drawable(map)) return
  if (map.getLayer(layerId)) {
    map.removeLayer(layerId)
  }
  if (map.getSource(sourceId)) {
    map.removeSource(sourceId)
  }
}

export function useHeatmapLayer(options: HeatmapLayerOptions): HeatmapLayerApi {
  const sourceId = options.sourceId ?? HEATMAP_SOURCE_ID
  const layerId = options.layerId ?? HEATMAP_LAYER_ID

  const collection = ref(HEATMAP_EMPTY_COLLECTION)
  const summary = ref<HeatmapSummary | null>(null)
  const status = ref<'idle' | 'computing' | 'ready' | 'error'>('idle')
  const error = ref<string | null>(null)

  let worker: HeatmapWorkerHandle | null = null
  let requestId = 0
  let latestRequestId = 0

  const enabled = computed(() => toValue(options.enabled ?? true))
  const map = computed(
    () => (toValue(options.map) ?? null) as HeatmapMap | null,
  )

  function applyResult(result: HeatmapBuildResult): void {
    collection.value = result.dataset
    summary.value = result.summary
    status.value = 'ready'
    error.value = null
    options.onUpdate?.(result)
    syncMap(map.value, sourceId, layerId, enabled.value, result.dataset)
  }

  function fail(reason: string): void {
    logger.error('[map] The busy areas did not load', reason)
    status.value = 'error'
    error.value = 'Tabiki could not find the busy areas. Try again.'
  }

  function applySyncFallback(): void {
    const result = buildHeatmapCollection(buildRequestPayload(options))
    applyResult(result)
  }

  function disposeWorker(): void {
    worker?.terminate()
    worker = null
  }

  function ensureWorker(): HeatmapWorkerHandle | null {
    if (worker) return worker
    worker = createWorkerHandle(options.workerFactory)

    if (!worker) {
      return null
    }

    worker.onmessage = (event) => {
      const payload = event.data
      if (!payload || typeof payload !== 'object') return
      if (payload.type === 'result') {
        if (payload.requestId !== latestRequestId) return
        applyResult(payload.result)
        return
      }

      if (payload.type === 'error') {
        if (payload.requestId !== latestRequestId) return
        fail(payload.error)
      }
    }

    worker.onerror = (event) => {
      fail(event.message)
      disposeWorker()
    }

    return worker
  }

  function refresh(): void {
    const payload = buildRequestPayload(options)
    requestId += 1
    latestRequestId = requestId

    if (!enabled.value) {
      collection.value = HEATMAP_EMPTY_COLLECTION
      summary.value = {
        mode: payload.mode,
        activeDayId: payload.activeDayId,
        pointCount: 0,
        poiCount: 0,
        coverageCount: 0,
        cellCount: 0,
        maxWeight: 0,
      }
      status.value = 'ready'
      error.value = null
      syncMap(map.value, sourceId, layerId, false, HEATMAP_EMPTY_COLLECTION)
      return
    }

    const activeWorker = ensureWorker()
    if (!activeWorker) {
      applySyncFallback()
      return
    }

    status.value = 'computing'
    error.value = null

    activeWorker.postMessage({
      type: 'compute',
      requestId,
      payload,
    })
  }

  watch(
    () => [
      enabled.value,
      map.value,
      toValue(options.mode),
      toValue(options.activeDayId ?? null) ?? null,
      toValue(options.items),
      toValue(options.poiPins),
      toValue(options.days),
      toValue(options.cellSizeMeters ?? null) ?? null,
      toValue(options.kernelRadiusMeters ?? null) ?? null,
    ],
    refresh,
    {
      deep: true,
      immediate: true,
    },
  )

  watch(
    [map, collection, enabled],
    ([nextMap, nextCollection, nextEnabled]) => {
      syncMap(nextMap, sourceId, layerId, nextEnabled, nextCollection)
    },
  )

  onScopeDispose(() => {
    removeMapArtifacts(map.value, sourceId, layerId)
    disposeWorker()
  })

  return {
    collection,
    summary,
    status,
    error,
    refresh,
    stop: () => {
      removeMapArtifacts(map.value, sourceId, layerId)
      disposeWorker()
    },
  }
}
