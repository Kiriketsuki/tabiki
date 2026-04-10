import {
  computed,
  onScopeDispose,
  ref,
  toValue,
  watch,
  type MaybeRefOrGetter,
} from 'vue'
import type { Map as MapLibreMap, GeoJSONSource } from 'maplibre-gl'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedRoute, RouteGap } from '@/domains/route/models/persisted'

type RouteLayerMap = MapLibreMap & {
  getSource(sourceId: string): GeoJSONSource | undefined
  getLayer(layerId: string): undefined | object
  addSource(sourceId: string, source: never): void
  addLayer(layer: never): void
  on(event: string, layerId: string, handler: (event: unknown) => void): void
  off(event: string, layerId: string, handler: (event: unknown) => void): void
  getCanvas(): HTMLCanvasElement
}

type RouteThreadKind = 'route'

type RouteThreadLayerKind = 'solid' | 'stale' | 'fallback'

type RouteThreadPoint = [number, number]

export interface RouteThreadTooltipData {
  readonly route_id: string
  readonly mode: PersistedRoute['mode']
  readonly distance_m: number
  readonly duration_s: number
  readonly from_day_id: string
  readonly to_day_id: string
  readonly from_item_id: string
  readonly to_item_id: string
  readonly is_fallback: boolean
  readonly stale: boolean
  readonly cross_day: boolean
  readonly day_label: string
}

export interface RouteThreadFeatureProperties {
  readonly kind: RouteThreadKind
  readonly layer_kind: RouteThreadLayerKind
  readonly route_id: string
  readonly mode: PersistedRoute['mode']
  readonly distance_m: number
  readonly duration_s: number
  readonly from_day_id: string
  readonly to_day_id: string
  readonly from_item_id: string
  readonly to_item_id: string
  readonly stale: boolean
  readonly cross_day: boolean
  readonly is_active_day: boolean
  readonly has_geometry: boolean
  readonly day_label: string
}

export interface RouteThreadFeature {
  readonly type: 'Feature'
  readonly geometry: {
    readonly type: 'LineString'
    readonly coordinates: readonly RouteThreadPoint[]
  }
  readonly properties: RouteThreadFeatureProperties
}

export interface RouteThreadDataset {
  readonly features: readonly RouteThreadFeature[]
  readonly tooltipByRouteId: ReadonlyMap<string, RouteThreadTooltipData>
  readonly gapCount: number
}

export interface RouteLayerPayload {
  readonly map: MaybeRefOrGetter<MapLibreMap | null | undefined>
  readonly routes: MaybeRefOrGetter<readonly PersistedRoute[]>
  readonly gaps?: MaybeRefOrGetter<readonly RouteGap[]>
  readonly items: MaybeRefOrGetter<readonly PersistedItem[]>
  readonly days: MaybeRefOrGetter<readonly PersistedDay[]>
  readonly activeDayId?: MaybeRefOrGetter<string | null | undefined>
  readonly onRouteClick?: (payload: RouteThreadTooltipData) => void
}

interface RouteItemLookup {
  readonly item: PersistedItem
  readonly day: PersistedDay | null
}

const SOURCE_ID = 'trkip-route-threads'

const LAYER_IDS = {
  activeSolid: `${SOURCE_ID}-active-solid`,
  activeStale: `${SOURCE_ID}-active-stale`,
  activeFallback: `${SOURCE_ID}-active-fallback`,
  inactiveSolid: `${SOURCE_ID}-inactive-solid`,
  inactiveStale: `${SOURCE_ID}-inactive-stale`,
  inactiveFallback: `${SOURCE_ID}-inactive-fallback`,
} as const

function isFiniteCoordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function getPoint(
  location: PersistedItem['location'] | undefined,
): RouteThreadPoint | null {
  if (
    !location ||
    !isFiniteCoordinate(location.lng) ||
    !isFiniteCoordinate(location.lat)
  ) {
    return null
  }

  return [location.lng, location.lat]
}

function getDayLabel(day: PersistedDay | null, fallbackId: string): string {
  if (!day) return fallbackId
  const title = day.title?.trim()
  if (title) {
    return `Day ${day.day_number} · ${title}`
  }
  return `Day ${day.day_number}`
}

function getItemLookup(
  items: readonly PersistedItem[],
  days: readonly PersistedDay[],
): ReadonlyMap<string, RouteItemLookup> {
  const daysById = new Map(days.map((day) => [day.id, day]))
  return new Map(
    items.map((item) => [
      item.id,
      {
        item,
        day: daysById.get(item.day_id) ?? null,
      },
    ]),
  )
}

function buildGeometry(
  route: PersistedRoute,
  fromPoint: RouteThreadPoint | null,
  toPoint: RouteThreadPoint | null,
): {
  readonly coordinates: readonly RouteThreadPoint[]
  readonly hasGeometry: boolean
} | null {
  if (route.geometry?.type === 'LineString') {
    const coordinates = route.geometry.coordinates.filter(
      (coordinate): coordinate is RouteThreadPoint =>
        Array.isArray(coordinate) &&
        coordinate.length === 2 &&
        isFiniteCoordinate(coordinate[0]) &&
        isFiniteCoordinate(coordinate[1]),
    )

    if (coordinates.length >= 2) {
      return { coordinates, hasGeometry: true }
    }
  }

  if (!fromPoint || !toPoint) {
    return null
  }

  return { coordinates: [fromPoint, toPoint], hasGeometry: false }
}

function buildTooltipPayload(
  route: PersistedRoute,
  fromLookup: RouteItemLookup | null,
  toLookup: RouteItemLookup | null,
  hasGeometry: boolean,
): RouteThreadTooltipData {
  const day = fromLookup?.day ?? toLookup?.day ?? null
  return {
    route_id: route.id,
    mode: route.mode,
    distance_m: route.distance_m,
    duration_s: route.duration_s,
    from_day_id: route.from_day_id,
    to_day_id: route.to_day_id,
    from_item_id: route.from_item_id,
    to_item_id: route.to_item_id,
    is_fallback: !hasGeometry,
    stale: route.stale,
    cross_day: route.cross_day,
    day_label: getDayLabel(day, route.from_day_id),
  }
}

export function buildRouteThreadDataset(params: {
  readonly routes: readonly PersistedRoute[]
  readonly gaps: readonly RouteGap[]
  readonly items: readonly PersistedItem[]
  readonly days: readonly PersistedDay[]
  readonly activeDayId: string | null
}): RouteThreadDataset {
  const lookup = getItemLookup(params.items, params.days)
  const features: RouteThreadFeature[] = []
  const tooltipByRouteId = new Map<string, RouteThreadTooltipData>()

  for (const route of params.routes) {
    const fromLookup = lookup.get(route.from_item_id) ?? null
    const toLookup = lookup.get(route.to_item_id) ?? null
    const fromPoint = getPoint(fromLookup?.item.location)
    const toPoint = getPoint(toLookup?.item.location)
    const geometry = buildGeometry(route, fromPoint, toPoint)

    if (!geometry) continue

    const dayIds = [route.from_day_id, route.to_day_id]
    const isActiveDay =
      params.activeDayId == null || dayIds.includes(params.activeDayId)
    const layerKind: RouteThreadLayerKind = geometry.hasGeometry
      ? route.stale
        ? 'stale'
        : 'solid'
      : 'fallback'

    const feature: RouteThreadFeature = {
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: geometry.coordinates,
      },
      properties: {
        kind: 'route',
        layer_kind: layerKind,
        route_id: route.id,
        mode: route.mode,
        distance_m: route.distance_m,
        duration_s: route.duration_s,
        from_day_id: route.from_day_id,
        to_day_id: route.to_day_id,
        from_item_id: route.from_item_id,
        to_item_id: route.to_item_id,
        stale: route.stale,
        cross_day: route.cross_day,
        is_active_day: isActiveDay,
        has_geometry: geometry.hasGeometry,
        day_label: getDayLabel(
          fromLookup?.day ?? toLookup?.day ?? null,
          route.from_day_id,
        ),
      },
    }

    features.push(feature)
    tooltipByRouteId.set(
      route.id,
      buildTooltipPayload(route, fromLookup, toLookup, geometry.hasGeometry),
    )
  }

  return {
    features,
    tooltipByRouteId,
    gapCount: params.gaps.length,
  }
}

function routeLayerId(feature: RouteThreadFeature): string {
  if (feature.properties.layer_kind === 'fallback') {
    return feature.properties.is_active_day
      ? LAYER_IDS.activeFallback
      : LAYER_IDS.inactiveFallback
  }

  if (feature.properties.layer_kind === 'stale') {
    return feature.properties.is_active_day
      ? LAYER_IDS.activeStale
      : LAYER_IDS.inactiveStale
  }

  return feature.properties.is_active_day
    ? LAYER_IDS.activeSolid
    : LAYER_IDS.inactiveSolid
}

function buildSourceData(dataset: RouteThreadDataset): {
  readonly type: 'FeatureCollection'
  readonly features: readonly RouteThreadFeature[]
} {
  return {
    type: 'FeatureCollection',
    features: dataset.features,
  }
}

function layerStyle(
  filter: unknown[],
  kind: 'solid' | 'stale' | 'fallback',
  active: boolean,
): Record<string, unknown> {
  const baseOpacity = active ? 0.9 : 0.34
  const width = active ? 4.2 : 2.4
  const fallbackDash = kind === 'fallback' ? [1.2, 1.6] : undefined
  const staleDash = kind === 'stale' ? [2, 1.5] : undefined

  return {
    id: '',
    type: 'line',
    source: SOURCE_ID,
    filter,
    layout: {
      'line-cap': 'round',
      'line-join': 'round',
    },
    paint: {
      'line-color': active ? '#1d4ed8' : '#64748b',
      'line-width': [
        'interpolate',
        ['linear'],
        ['zoom'],
        7,
        width * 0.85,
        11,
        width,
        14,
        width + 1.5,
      ],
      'line-opacity': [
        'interpolate',
        ['linear'],
        ['zoom'],
        7,
        baseOpacity * 0.5,
        10,
        baseOpacity,
        14,
        active ? 1 : baseOpacity + 0.14,
      ],
      ...(fallbackDash ? { 'line-dasharray': fallbackDash } : {}),
      ...(staleDash ? { 'line-dasharray': staleDash } : {}),
    },
  }
}

function layerFilter(
  layerKind: RouteThreadLayerKind,
  active: boolean,
): unknown[] {
  return [
    'all',
    ['==', ['get', 'layer_kind'], layerKind],
    ['==', ['get', 'is_active_day'], active],
  ]
}

function ensureLayer(
  map: RouteLayerMap,
  id: string,
  layer: Record<string, unknown>,
): void {
  if (map.getLayer(id)) return
  map.addLayer({ ...layer, id } as never)
}

function ensureSource(map: RouteLayerMap, dataset: RouteThreadDataset): void {
  const existing = map.getSource(SOURCE_ID)
  const sourceData = buildSourceData(dataset)

  if (!existing) {
    map.addSource(SOURCE_ID, {
      type: 'geojson',
      data: sourceData,
    } as never)
  } else {
    ;(existing as GeoJSONSource & { setData(data: unknown): void }).setData(
      sourceData,
    )
  }

  ensureLayer(
    map,
    LAYER_IDS.activeSolid,
    layerStyle(layerFilter('solid', true), 'solid', true),
  )
  ensureLayer(
    map,
    LAYER_IDS.activeStale,
    layerStyle(layerFilter('stale', true), 'stale', true),
  )
  ensureLayer(
    map,
    LAYER_IDS.activeFallback,
    layerStyle(layerFilter('fallback', true), 'fallback', true),
  )
  ensureLayer(
    map,
    LAYER_IDS.inactiveSolid,
    layerStyle(layerFilter('solid', false), 'solid', false),
  )
  ensureLayer(
    map,
    LAYER_IDS.inactiveStale,
    layerStyle(layerFilter('stale', false), 'stale', false),
  )
  ensureLayer(
    map,
    LAYER_IDS.inactiveFallback,
    layerStyle(layerFilter('fallback', false), 'fallback', false),
  )
}

function featureToTooltipData(
  feature: RouteThreadFeature,
): RouteThreadTooltipData {
  return {
    route_id: feature.properties.route_id,
    mode: feature.properties.mode,
    distance_m: feature.properties.distance_m,
    duration_s: feature.properties.duration_s,
    from_day_id: feature.properties.from_day_id,
    to_day_id: feature.properties.to_day_id,
    from_item_id: feature.properties.from_item_id,
    to_item_id: feature.properties.to_item_id,
    is_fallback: !feature.properties.has_geometry,
    stale: feature.properties.stale,
    cross_day: feature.properties.cross_day,
    day_label: feature.properties.day_label,
  }
}

export function useRouteLayer(options: RouteLayerPayload) {
  const activeDayId = computed(() => toValue(options.activeDayId) ?? null)
  const dataset = computed(() =>
    buildRouteThreadDataset({
      routes: toValue(options.routes),
      gaps: toValue(options.gaps ?? []),
      items: toValue(options.items),
      days: toValue(options.days),
      activeDayId: activeDayId.value,
    }),
  )

  const selectedRoute = ref<RouteThreadTooltipData | null>(null)
  let detachMapListeners: (() => void) | null = null

  function syncMap(): void {
    const map = toValue(options.map) as RouteLayerMap | null | undefined
    if (!map || typeof map.addSource !== 'function') return
    ensureSource(map, dataset.value)
  }

  function attachClickHandlers(map: RouteLayerMap): void {
    detachMapListeners?.()

    const layerIds = Object.values(LAYER_IDS)
    const clickHandlers = new Map<string, (event: unknown) => void>()
    const enterHandlers = new Map<string, () => void>()
    const leaveHandlers = new Map<string, () => void>()

    for (const layerId of layerIds) {
      const clickHandler = (event: unknown) => {
        const mapFeature = (
          event as { features?: readonly RouteThreadFeature[] }
        ).features?.[0]
        if (!mapFeature) return
        const payload = featureToTooltipData(mapFeature)
        selectedRoute.value = payload
        options.onRouteClick?.(payload)
      }
      const enterHandler = () => {
        map.getCanvas().style.cursor = 'pointer'
      }
      const leaveHandler = () => {
        map.getCanvas().style.cursor = ''
      }

      clickHandlers.set(layerId, clickHandler)
      enterHandlers.set(layerId, enterHandler)
      leaveHandlers.set(layerId, leaveHandler)

      map.on('click', layerId, clickHandler)
      map.on('mouseenter', layerId, enterHandler)
      map.on('mouseleave', layerId, leaveHandler)
    }

    detachMapListeners = () => {
      for (const layerId of layerIds) {
        const clickHandler = clickHandlers.get(layerId)
        const enterHandler = enterHandlers.get(layerId)
        const leaveHandler = leaveHandlers.get(layerId)
        if (clickHandler) map.off('click', layerId, clickHandler)
        if (enterHandler) map.off('mouseenter', layerId, enterHandler)
        if (leaveHandler) map.off('mouseleave', layerId, leaveHandler)
      }
    }
  }

  watch(
    dataset,
    () => {
      syncMap()
    },
    { immediate: true },
  )

  watch(
    () => toValue(options.map),
    (map) => {
      if (!map) return
      syncMap()
      attachClickHandlers(map as RouteLayerMap)
    },
    { immediate: true },
  )

  function removeRouteArtifacts(): void {
    const map = toValue(options.map) as RouteLayerMap | null | undefined
    if (!map || typeof map.getLayer !== 'function') return

    for (const layerId of Object.values(LAYER_IDS)) {
      if (map.getLayer(layerId)) {
        map.removeLayer(layerId)
      }
    }
    if (map.getSource(SOURCE_ID)) {
      map.removeSource(SOURCE_ID)
    }
  }

  onScopeDispose(() => {
    detachMapListeners?.()
    detachMapListeners = null
    removeRouteArtifacts()
  })

  return {
    sourceId: SOURCE_ID,
    layerIds: LAYER_IDS,
    dataset,
    selectedRoute,
    refresh: syncMap,
    getRouteLayerId: routeLayerId,
    buildTooltipData: featureToTooltipData,
  }
}
