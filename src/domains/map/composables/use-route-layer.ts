import { isPoint } from '@/shared/point'
import {
  computed,
  onScopeDispose,
  ref,
  toValue,
  watch,
  type MaybeRefOrGetter,
} from 'vue'
import type {
  Map as MapLibreMap,
  GeoJSONSource,
  StyleSpecification,
} from 'maplibre-gl'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedRoute, RouteGap } from '@/domains/route/models/persisted'
import type { Feature, LineString } from 'geojson'
import { compareStops } from '@/domains/today/time-zones'
import { DAY_MAP, DARK_MAP } from '@/styles/map-inks'
import { ROUTE_LAYER_IDS } from '@/domains/map/utils/layer-ids'
import { drawable } from '@/domains/map/utils/drawing-memory'

type RouteLayerMap = MapLibreMap & {
  getSource(sourceId: string): GeoJSONSource | undefined
  getLayer(layerId: string): undefined | object
  addSource(sourceId: string, source: never): void
  addLayer(layer: never, beforeId?: string): void
  getStyle?(): StyleSpecification | undefined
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
  readonly links: readonly Feature<LineString>[]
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
const EDGE_ID = SOURCE_ID + '-edge'
const LINK_ID = SOURCE_ID + '-pencil'
const POINTER_ID = SOURCE_ID + '-pointer'
/** The pencil line is two pixels wide. A mouse needs more to find it. */
const POINTER_WIDTH_PX = 24

function getPoint(
  location: PersistedItem['location'] | undefined,
): RouteThreadPoint | null {
  return isPoint(location) ? [location.lng, location.lat] : null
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
        isPoint({ lng: coordinate[0], lat: coordinate[1] }),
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

interface Plan {
  readonly routes: readonly PersistedRoute[]
  readonly gaps: readonly RouteGap[]
  readonly items: readonly PersistedItem[]
  readonly days: readonly PersistedDay[]
  readonly activeDayId: string | null
}

// A pencil joins consecutive places before a route exists. A calculated leg
// owns its whole span, including transport stops. Never bridge a recorded gap.
function pencilLinks(plan: Plan) {
  const byDay = new Map<string, PersistedItem[]>()
  for (const item of plan.items) {
    const day = byDay.get(item.day_id) ?? []
    day.push(item)
    byDay.set(item.day_id, day)
  }
  const spans = new Map(
    [...plan.routes, ...plan.gaps].map((leg) => [
      leg.from_item_id,
      leg.to_item_id,
    ]),
  )
  const links: Feature<LineString>[] = []
  for (const [id, day] of byDay) {
    day.sort(compareStops)
    const index = new Map(day.map((item, i) => [item.id, i]))
    for (let i = 0; i < day.length - 1; i++) {
      const end = spans.get(day[i].id)
      const to = end ? index.get(end) : undefined
      if (to !== undefined && to > i) {
        i = to - 1
        continue
      }
      const a = getPoint(day[i].location)
      const b = getPoint(day[i + 1].location)
      if (!a || !b || (a[0] === b[0] && a[1] === b[1])) continue
      links.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: [a, b] },
        properties: {
          layer_kind: 'pencil',
          is_active_day: !plan.activeDayId || plan.activeDayId === id,
        },
      })
    }
  }
  return links
}

export function buildRouteThreadDataset(params: Plan): RouteThreadDataset {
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
    links: pencilLinks(params),
  }
}

function routeLayerId(feature: RouteThreadFeature): string {
  if (feature.properties.layer_kind === 'fallback') {
    return feature.properties.is_active_day
      ? ROUTE_LAYER_IDS.activeFallback
      : ROUTE_LAYER_IDS.inactiveFallback
  }

  if (feature.properties.layer_kind === 'stale') {
    return feature.properties.is_active_day
      ? ROUTE_LAYER_IDS.activeStale
      : ROUTE_LAYER_IDS.inactiveStale
  }

  return feature.properties.is_active_day
    ? ROUTE_LAYER_IDS.activeSolid
    : ROUTE_LAYER_IDS.inactiveSolid
}

function buildSourceData(dataset: RouteThreadDataset): {
  readonly type: 'FeatureCollection'
  readonly features: readonly (RouteThreadFeature | Feature<LineString>)[]
} {
  return {
    type: 'FeatureCollection',
    features: [...dataset.links, ...dataset.features],
  }
}

function layerStyle(
  filter: unknown[],
  kind: 'solid' | 'stale' | 'fallback',
  active: boolean,
): Record<string, unknown> {
  const width = active ? 1.8 : 1.2
  const fallbackDash = kind === 'fallback' ? [4.5, 1.5] : undefined
  const staleDash = kind === 'stale' ? [1, 2] : undefined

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
      'line-color': active ? DAY_MAP.pen : DAY_MAP.quiet,
      'line-width': [
        'interpolate',
        ['linear'],
        ['zoom'],
        7,
        width * 0.85,
        11,
        width,
        14,
        width + 1,
      ],
      'line-opacity': active ? 0.97 : 0.44,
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
  map.addLayer({ ...layer, id } as never, firstNameLayer(map))
}

/**
 * The names of the map print over a route, so a line never cuts a name. All
 * names of the map stand above its last road. Our own layers have no tile layer.
 */
function firstNameLayer(map: RouteLayerMap): string | undefined {
  const printed = (map.getStyle?.()?.layers ?? []).filter(
    (layer) => 'source-layer' in layer,
  )
  const lastShape = printed.findLastIndex(({ type }) => type !== 'symbol')
  return printed[lastShape + 1]?.id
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

  // Nobody sees this line. It only tells when the mouse is near a route.
  ensureLayer(map, POINTER_ID, {
    type: 'line',
    source: SOURCE_ID,
    filter: ['!=', ['get', 'layer_kind'], 'pencil'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-width': POINTER_WIDTH_PX, 'line-opacity': 0 },
  })

  // A paper edge separates the pencil line from roads, even in grey.
  ensureLayer(map, EDGE_ID, {
    type: 'line',
    source: SOURCE_ID,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': DAY_MAP.bg,
      'line-width': ['interpolate', ['linear'], ['zoom'], 7, 3.6, 11, 4, 14, 5],
      'line-opacity': ['case', ['get', 'is_active_day'], 0.95, 0.35],
    },
    metadata: { night: { 'line-color': DARK_MAP.bg } },
  })

  ensureLayer(map, LINK_ID, {
    type: 'line',
    source: SOURCE_ID,
    filter: ['==', ['get', 'layer_kind'], 'pencil'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': DAY_MAP.pen,
      'line-width': 1.65,
      'line-opacity': ['case', ['get', 'is_active_day'], 0.97, 0.35],
    },
    metadata: { night: { 'line-color': DARK_MAP.pen } },
  })
  ensureLayer(
    map,
    ROUTE_LAYER_IDS.activeSolid,
    layerStyle(layerFilter('solid', true), 'solid', true),
  )
  ensureLayer(
    map,
    ROUTE_LAYER_IDS.activeStale,
    layerStyle(layerFilter('stale', true), 'stale', true),
  )
  ensureLayer(
    map,
    ROUTE_LAYER_IDS.activeFallback,
    layerStyle(layerFilter('fallback', true), 'fallback', true),
  )
  ensureLayer(
    map,
    ROUTE_LAYER_IDS.inactiveSolid,
    layerStyle(layerFilter('solid', false), 'solid', false),
  )
  ensureLayer(
    map,
    ROUTE_LAYER_IDS.inactiveStale,
    layerStyle(layerFilter('stale', false), 'stale', false),
  )
  ensureLayer(
    map,
    ROUTE_LAYER_IDS.inactiveFallback,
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
    const map = drawable(toValue(options.map) as RouteLayerMap | null)
    if (!map || typeof map.addSource !== 'function') return
    ensureSource(map, dataset.value)
  }

  function attachClickHandlers(map: RouteLayerMap): void {
    detachMapListeners?.()

    const layerIds = Object.values(ROUTE_LAYER_IDS)
    const clickHandlers = new Map<string, (event: unknown) => void>()
    const enterHandler = () => {
      map.getCanvas().style.cursor = 'pointer'
    }
    const leaveHandler = () => {
      map.getCanvas().style.cursor = ''
    }
    map.on('mouseenter', POINTER_ID, enterHandler)
    map.on('mouseleave', POINTER_ID, leaveHandler)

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

      clickHandlers.set(layerId, clickHandler)
      map.on('click', layerId, clickHandler)
    }

    detachMapListeners = () => {
      map.off('mouseenter', POINTER_ID, enterHandler)
      map.off('mouseleave', POINTER_ID, leaveHandler)
      for (const layerId of layerIds) {
        const clickHandler = clickHandlers.get(layerId)
        if (clickHandler) map.off('click', layerId, clickHandler)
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
    const map = drawable(toValue(options.map) as RouteLayerMap | null)
    if (!map || typeof map.getLayer !== 'function') return

    for (const layerId of [
      POINTER_ID,
      EDGE_ID,
      LINK_ID,
      ...Object.values(ROUTE_LAYER_IDS),
    ]) {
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
    layerIds: ROUTE_LAYER_IDS,
    dataset,
    selectedRoute,
    refresh: syncMap,
    getRouteLayerId: routeLayerId,
    buildTooltipData: featureToTooltipData,
  }
}
