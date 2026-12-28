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
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  MapGeoJSONFeature,
} from 'maplibre-gl'
import type { FeatureCollection, Point } from 'geojson'
import { STREET_LEVEL_LAYER_ID } from '@/domains/map/utils/layer-ids'
import { drawable } from '@/domains/map/utils/drawing-memory'

export interface StreetLevelCoveragePoint {
  readonly id: string
  readonly image_key: string
  readonly lat: number
  readonly lng: number
  readonly captured_at: string | null
  readonly thumbnail_url: string | null
  readonly viewer_url: string
  readonly sequence_id: string | null
}

export interface StreetLevelSelection {
  readonly point: StreetLevelCoveragePoint
  readonly clicked_at: string
  readonly source: 'mapillary'
}

export interface StreetLevelFeatureProperties {
  readonly pointId: string
  readonly imageKey: string
  readonly capturedAt: string
  readonly thumbnailUrl: string
  readonly viewerUrl: string
  readonly sequenceId: string
}

export type StreetLevelStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface StreetLevelLayerOptions {
  readonly map: MaybeRefOrGetter<MapLibreMap | null | undefined>
  readonly bbox?: MaybeRefOrGetter<
    readonly [number, number, number, number] | null | undefined
  >
  readonly enabled?: MaybeRefOrGetter<boolean>
  readonly token?: MaybeRefOrGetter<string | null | undefined>
  readonly fetchImpl?: typeof fetch
  readonly baseUrl?: string
  readonly limit?: MaybeRefOrGetter<number | undefined>
  readonly sourceId?: string
  readonly layerId?: string
  readonly onSelect?: (selection: StreetLevelSelection) => void
  readonly onUpdate?: (points: readonly StreetLevelCoveragePoint[]) => void
  readonly online?: MaybeRefOrGetter<boolean>
  readonly isOnline?: () => boolean
}

export interface StreetLevelLayerApi {
  readonly points: Ref<readonly StreetLevelCoveragePoint[]>
  readonly collection: Ref<
    FeatureCollection<Point, StreetLevelFeatureProperties>
  >
  readonly selectedPoint: Ref<StreetLevelSelection | null>
  readonly status: Ref<StreetLevelStatus>
  readonly loading: Ref<boolean>
  readonly error: Ref<string | null>
  refresh(): Promise<void>
  stop(): void
}

const DEFAULT_BASE_URL = 'https://graph.mapillary.com'
const DEFAULT_SOURCE_ID = 'trkip-streetlevel'
const DEFAULT_LIMIT = 100
const EMPTY_COLLECTION: FeatureCollection<Point, StreetLevelFeatureProperties> =
  {
    type: 'FeatureCollection',
    features: [],
  }

type StreetLevelMap = MapLibreMap & {
  getSource(sourceId: string): GeoJSONSource | undefined
  getLayer(layerId: string): undefined | object
  getBounds?(): unknown
  addSource(sourceId: string, source: never): void
  addLayer(layer: never): void
  removeSource(sourceId: string): void
  removeLayer(layerId: string): void
  setLayoutProperty?(layerId: string, name: string, value: string): void
  on?(event: 'click', layerId: string, handler: (event: unknown) => void): void
  off?(event: 'click', layerId: string, handler: (event: unknown) => void): void
}

type StreetLevelSource = GeoJSONSource & {
  setData(data: FeatureCollection<Point, StreetLevelFeatureProperties>): void
}

interface MapillaryCoverageNode {
  readonly id?: string
  readonly image_key?: string
  readonly computed_geometry?: {
    readonly type?: string
    readonly coordinates?: readonly [number, number]
  }
  readonly geometry?: {
    readonly type?: string
    readonly coordinates?: readonly [number, number]
  }
  readonly captured_at?: string
  readonly thumb_256_url?: string
  readonly thumb_original_url?: string
  readonly sequence_id?: string
}

interface MapillaryCoveragePayload {
  readonly data?:
    | readonly MapillaryCoverageNode[]
    | {
        readonly edges?: readonly {
          readonly node?: MapillaryCoverageNode
        }[]
      }
}

function isFiniteCoordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isStreetLevelSource(source: unknown): source is StreetLevelSource {
  return Boolean(source && typeof source === 'object' && 'setData' in source)
}

function normalizeText(input: string): string {
  return input.trim().replace(/\s+/g, ' ')
}

function buildMapillaryWebUrl(imageKey: string): string {
  return `https://www.mapillary.com/app/?pKey=${encodeURIComponent(imageKey)}`
}

function extractNodes(
  payload: MapillaryCoveragePayload,
): MapillaryCoverageNode[] {
  const direct = payload.data
  if (Array.isArray(direct)) return [...direct]

  if (direct && typeof direct === 'object') {
    const edges = 'edges' in direct ? (direct.edges ?? []) : []
    return edges
      .map((edge: { readonly node?: MapillaryCoverageNode }) => edge.node)
      .filter(
        (
          node: MapillaryCoverageNode | undefined,
        ): node is MapillaryCoverageNode => node != null,
      )
  }

  return []
}

function extractCoordinates(
  node: MapillaryCoverageNode,
): readonly [number, number] | null {
  const candidate =
    node.computed_geometry?.coordinates ?? node.geometry?.coordinates ?? null

  if (
    Array.isArray(candidate) &&
    candidate.length === 2 &&
    isFiniteCoordinate(candidate[0]) &&
    isFiniteCoordinate(candidate[1])
  ) {
    return [candidate[0], candidate[1]]
  }

  return null
}

function toPoint(node: MapillaryCoverageNode): StreetLevelCoveragePoint | null {
  const coordinates = extractCoordinates(node)
  const imageKey = node.image_key ?? node.id ?? ''
  if (!coordinates || !imageKey) return null

  const thumbnail = node.thumb_256_url ?? node.thumb_original_url ?? null
  return {
    id: imageKey,
    image_key: imageKey,
    lat: coordinates[1],
    lng: coordinates[0],
    captured_at: node.captured_at ?? null,
    thumbnail_url: thumbnail,
    viewer_url: buildMapillaryWebUrl(imageKey),
    sequence_id: node.sequence_id ?? null,
  }
}

function toFeature(point: StreetLevelCoveragePoint): {
  readonly type: 'Feature'
  readonly id: string
  readonly geometry: {
    readonly type: 'Point'
    readonly coordinates: [number, number]
  }
  readonly properties: StreetLevelFeatureProperties
} {
  return {
    type: 'Feature',
    id: point.id,
    geometry: {
      type: 'Point',
      coordinates: [point.lng, point.lat],
    },
    properties: {
      pointId: point.id,
      imageKey: point.image_key,
      capturedAt: point.captured_at ?? '',
      thumbnailUrl: point.thumbnail_url ?? '',
      viewerUrl: point.viewer_url,
      sequenceId: point.sequence_id ?? '',
    },
  }
}

function buildCollection(
  points: readonly StreetLevelCoveragePoint[],
): FeatureCollection<Point, StreetLevelFeatureProperties> {
  return {
    type: 'FeatureCollection',
    features: points.map(toFeature),
  }
}

function buildRequestUrl(
  baseUrl: string,
  bbox: readonly [number, number, number, number],
  limit: number,
): string {
  const url = new URL('/images', baseUrl)
  url.searchParams.set(
    'fields',
    'id,image_key,computed_geometry,captured_at,thumb_256_url,thumb_original_url,sequence_id',
  )
  url.searchParams.set('bbox', bbox.join(','))
  url.searchParams.set('limit', String(limit))
  return url.toString()
}

function createLayerConfig(
  layerId: string,
  sourceId: string,
  visible: boolean,
) {
  return {
    id: layerId,
    type: 'circle',
    source: sourceId,
    layout: {
      visibility: visible ? 'visible' : 'none',
    },
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 15, 8],
      'circle-color': '#f59e0b',
      'circle-opacity': 0.9,
      'circle-stroke-width': 1.5,
      'circle-stroke-color': '#ffffff',
    },
  } as const
}

function extractMapBbox(
  map: StreetLevelMap | null,
): readonly [number, number, number, number] | null {
  const bounds = map?.getBounds?.()
  if (!bounds) return null

  const candidate =
    typeof (bounds as { toArray?: () => unknown }).toArray === 'function'
      ? (bounds as { toArray: () => unknown }).toArray()
      : bounds

  if (
    Array.isArray(candidate) &&
    candidate.length === 2 &&
    Array.isArray(candidate[0]) &&
    Array.isArray(candidate[1])
  ) {
    const [west, south] = candidate[0]
    const [east, north] = candidate[1]

    if (
      isFiniteCoordinate(west) &&
      isFiniteCoordinate(south) &&
      isFiniteCoordinate(east) &&
      isFiniteCoordinate(north)
    ) {
      return [west, south, east, north]
    }
  }

  return null
}

function syncMap(
  map: StreetLevelMap | null,
  sourceId: string,
  layerId: string,
  enabled: boolean,
  collection: FeatureCollection<Point, StreetLevelFeatureProperties>,
): void {
  if (!map || !drawable(map)) return

  const visible = enabled && collection.features.length > 0
  const existing = map.getSource(sourceId)
  const layerExists = Boolean(map.getLayer(layerId))

  if (isStreetLevelSource(existing)) {
    existing.setData(collection)
  } else if (visible || layerExists || existing) {
    if (layerExists) {
      map.removeLayer(layerId)
    }
    if (existing) {
      map.removeSource(sourceId)
    }

    map.addSource(sourceId, {
      type: 'geojson',
      data: collection,
      // MapLibre drops a text id, so taps and colours need this property.
      promoteId: 'pointId',
    } as never)
    map.addLayer(createLayerConfig(layerId, sourceId, visible) as never)
  } else {
    return
  }

  if (map.getLayer(layerId)) {
    map.setLayoutProperty?.(layerId, 'visibility', visible ? 'visible' : 'none')
  }
}

function removeMapArtifacts(
  map: StreetLevelMap | null,
  sourceId: string,
  layerId: string,
  clickHandler: ((event: unknown) => void) | null,
): void {
  if (!map || !drawable(map)) return
  if (clickHandler) {
    map.off?.('click', layerId, clickHandler)
  }
  if (map.getLayer(layerId)) {
    map.removeLayer(layerId)
  }
  if (map.getSource(sourceId)) {
    map.removeSource(sourceId)
  }
}

export function buildStreetlevelCollection(
  payload: MapillaryCoveragePayload,
): readonly StreetLevelCoveragePoint[] {
  const seen = new Set<string>()
  const points: StreetLevelCoveragePoint[] = []

  for (const node of extractNodes(payload)) {
    const point = toPoint(node)
    if (!point || seen.has(point.id)) continue
    seen.add(point.id)
    points.push(point)
  }

  return points
}

export function useStreetlevelLayer(
  options: StreetLevelLayerOptions,
): StreetLevelLayerApi {
  const sourceId = options.sourceId ?? DEFAULT_SOURCE_ID
  const layerId = options.layerId ?? STREET_LEVEL_LAYER_ID

  const points = ref<readonly StreetLevelCoveragePoint[]>([])
  const collection = ref(EMPTY_COLLECTION)
  const selectedPoint = ref<StreetLevelSelection | null>(null)
  const status = ref<StreetLevelStatus>('idle')
  const error = ref<string | null>(null)
  const loading = computed(() => status.value === 'loading')

  let requestId = 0
  let latestRequestId = 0
  let clickHandler: ((event: unknown) => void) | null = null

  const map = computed(
    () => (toValue(options.map) ?? null) as StreetLevelMap | null,
  )
  const enabled = computed(() => toValue(options.enabled ?? false))
  const token = computed(() => {
    const explicit = toValue(options.token ?? null) ?? null
    return normalizeText(explicit ?? import.meta.env.VITE_MAPILLARY_TOKEN ?? '')
  })
  const bbox = computed(
    () => toValue(options.bbox ?? null) ?? extractMapBbox(map.value),
  )
  const limit = computed(() =>
    Math.max(toValue(options.limit ?? null) ?? DEFAULT_LIMIT, 1),
  )
  const isOnline = computed(() => {
    if (options.online != null) {
      return toValue(options.online)
    }

    if (options.isOnline) {
      return options.isOnline()
    }

    return typeof navigator === 'undefined' ? true : navigator.onLine
  })

  function ensureClickHandler(nextMap: StreetLevelMap | null): void {
    if (!nextMap || !drawable(nextMap)) return
    if (!nextMap.getLayer(layerId)) return

    if (!clickHandler) {
      clickHandler = (event: unknown) => {
        const candidate = event as {
          features?: readonly MapGeoJSONFeature[]
        }
        const feature = candidate.features?.[0]
        if (!feature?.id) return

        const point = points.value.find(
          (candidatePoint) => candidatePoint.id === String(feature.id),
        )
        if (!point) return

        const selection: StreetLevelSelection = {
          point,
          clicked_at: new Date().toISOString(),
          source: 'mapillary',
        }
        selectedPoint.value = selection
        options.onSelect?.(selection)
      }
    }

    if (nextMap.getLayer(layerId)) {
      nextMap.off?.('click', layerId, clickHandler)
    }
    nextMap.on?.('click', layerId, clickHandler)
  }

  async function refresh(): Promise<void> {
    const thisRequest = ++requestId
    latestRequestId = thisRequest

    if (!enabled.value) {
      points.value = []
      collection.value = EMPTY_COLLECTION
      selectedPoint.value = null
      status.value = 'idle'
      error.value = null
      syncMap(map.value, sourceId, layerId, false, EMPTY_COLLECTION)
      return
    }

    if (!isOnline.value) {
      points.value = []
      collection.value = EMPTY_COLLECTION
      selectedPoint.value = null
      status.value = 'idle'
      error.value = null
      syncMap(map.value, sourceId, layerId, false, EMPTY_COLLECTION)
      return
    }

    if (!token.value || !bbox.value) {
      points.value = []
      collection.value = EMPTY_COLLECTION
      selectedPoint.value = null
      status.value = 'idle'
      error.value = null
      syncMap(map.value, sourceId, layerId, false, EMPTY_COLLECTION)
      return
    }

    status.value = 'loading'
    error.value = null

    try {
      const response = await (options.fetchImpl ?? fetch)(
        buildRequestUrl(
          options.baseUrl ?? DEFAULT_BASE_URL,
          bbox.value,
          limit.value,
        ),
        {
          headers: {
            Authorization: `OAuth ${token.value}`,
            Accept: 'application/json',
          },
        },
      )

      if (!response.ok) {
        throw new Error(`Mapillary request failed (${response.status})`)
      }

      const payload = (await response.json()) as MapillaryCoveragePayload
      if (latestRequestId !== thisRequest) return

      const nextPoints = buildStreetlevelCollection(payload)
      points.value = nextPoints
      collection.value = buildCollection(nextPoints)
      status.value = 'ready'
      options.onUpdate?.(nextPoints)
      syncMap(map.value, sourceId, layerId, enabled.value, collection.value)
      ensureClickHandler(map.value)
    } catch (reason) {
      if (latestRequestId !== thisRequest) return

      points.value = []
      collection.value = EMPTY_COLLECTION
      selectedPoint.value = null
      status.value = 'error'
      logger.error('[map] The street photos did not load', reason)
      error.value = 'Tabiki could not get the street photos. Try again later.'
      syncMap(map.value, sourceId, layerId, false, EMPTY_COLLECTION)
    }
  }

  watch(
    () => map.value,
    (nextMap, previousMap) => {
      if (previousMap && previousMap !== nextMap) {
        removeMapArtifacts(previousMap, sourceId, layerId, clickHandler)
      }

      syncMap(nextMap, sourceId, layerId, enabled.value, collection.value)
      ensureClickHandler(nextMap)
    },
    { immediate: true },
  )

  watch(
    () => [enabled.value, bbox.value, token.value, limit.value] as const,
    () => {
      void refresh()
    },
    { immediate: true, deep: true },
  )

  onScopeDispose(() => {
    removeMapArtifacts(map.value, sourceId, layerId, clickHandler)
  })

  return {
    points,
    collection,
    selectedPoint,
    status,
    error,
    loading,
    refresh,
    stop: () => {
      removeMapArtifacts(map.value, sourceId, layerId, clickHandler)
    },
  }
}

export { buildMapillaryWebUrl }
export { useStreetlevelLayer as useStreetLevelLayer }
