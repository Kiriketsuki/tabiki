import { isPoint } from '@/shared/point'
import { cameraDuration } from '@/shared/motion'
import {
  computed,
  onScopeDispose,
  ref,
  toValue,
  watch,
  type MaybeRefOrGetter,
} from 'vue'
import type {
  ExpressionSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
  MapLayerMouseEvent,
} from 'maplibre-gl'
import type { Feature, FeatureCollection, Point, LineString } from 'geojson'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { PERSON_MOVE } from '@/domains/map/utils/person-move'
import { stopSign } from '@/shared/stop-sign'
import { compareStops } from '@/domains/today/time-zones'
import type { MapCorner } from '@/domains/map/stores/use-map-core'
import { placeNumbers } from '@/domains/map/utils/stop-layout'
import { TITLE_FONT } from '@/domains/map/services/atlas'
import { DARK_MAP, DAY_MAP } from '@/styles/map-inks'
import { ONLINE_MAP_FONT } from '@/domains/map/services/saved-style'
import { CLUSTER_LAYER_ID, STOP_LAYER_ID } from '@/domains/map/utils/layer-ids'
import { drawable } from '@/domains/map/utils/drawing-memory'

export interface MarkerLayerSelection {
  readonly item: PersistedItem
  readonly day: PersistedDay | null
}

export interface MarkerLayerOptions {
  readonly map: MaybeRefOrGetter<MapLibreMap | null>
  readonly items: MaybeRefOrGetter<readonly PersistedItem[]>
  readonly days: MaybeRefOrGetter<readonly PersistedDay[]>
  readonly activeDayId?: MaybeRefOrGetter<string | null>
  readonly nextItemId?: MaybeRefOrGetter<string | undefined>
  /** Only these stops of the active day get a number. */
  readonly nearItemIds?: MaybeRefOrGetter<readonly string[] | undefined>
  /** A small map shows only its day, and numbers without signs. */
  readonly isPlain?: MaybeRefOrGetter<boolean>
  readonly coveredCorner?: MaybeRefOrGetter<MapCorner | null>
  readonly sourceId?: string
  readonly clusterLayerId?: string
  readonly clusterCountLayerId?: string
  readonly pinLayerId?: string
  readonly clusterMaxZoom?: number
  readonly clusterRadius?: number
  readonly onSelect?: (selection: MarkerLayerSelection) => void
}

export interface MarkerFeatureProperties {
  readonly itemId: string
  readonly dayId: string
  readonly dayNumber: number
  readonly dayLabel: string
  readonly itemName: string
  readonly itemType: string
  readonly itemCategory: string
  readonly locationName: string
  readonly locationAddress: string
  readonly order: number
  readonly active: boolean
  readonly numbered: boolean
  readonly next: boolean
  readonly sign: string
  readonly shiftX?: number
  readonly shiftY?: number
  readonly hidden?: boolean
  readonly overflowCount?: number
  readonly nextPage?: number
  readonly singleTarget?: boolean
  readonly labelOffset?: number[]
  readonly iconOffset: number[]
  readonly numberOffset: number[]
}

const DEFAULT_SOURCE_ID = 'itinerary-markers'
const DEFAULT_CLUSTER_COUNT_LAYER_ID = 'itinerary-markers-cluster-count'

function normalizeDayNumber(day: PersistedDay | null): number {
  return day?.day_number ?? 0
}

function dayLabel(day: PersistedDay | null): string {
  if (!day) return 'Without a day'
  return day.title
    ? `Day ${day.day_number} · ${day.title}`
    : `Day ${day.day_number}`
}

function getDayMap(
  days: readonly PersistedDay[],
): ReadonlyMap<string, PersistedDay> {
  return new Map(days.map((day) => [day.id, day]))
}

function hasCoordinates(item: PersistedItem): item is PersistedItem & {
  readonly location: NonNullable<PersistedItem['location']> & {
    readonly lat: number
    readonly lng: number
  }
} {
  return isPoint(item.location)
}

export function buildMarkerCollection(params: {
  readonly items: readonly PersistedItem[]
  readonly days: readonly PersistedDay[]
  readonly activeDayId: string | null
  readonly nextItemId?: string
  readonly nearItemIds?: readonly string[]
  readonly isPlain?: boolean
}): FeatureCollection<Point, MarkerFeatureProperties> {
  const dayMap = getDayMap(params.days)

  const next = params.items.find((item) => item.id === params.nextItemId)
  const near = params.activeDayId
    ? params.nearItemIds?.length && new Set(params.nearItemIds)
    : undefined
  const counts = new Map<string, number>()
  const features = params.items
    .slice()
    .sort(
      (a, b) =>
        (dayMap.get(a.day_id)?.day_number ?? 0) -
          (dayMap.get(b.day_id)?.day_number ?? 0) || compareStops(a, b),
    )
    .flatMap<Feature<Point, MarkerFeatureProperties>>((item) => {
      const day = dayMap.get(item.day_id) ?? null
      const itemDayNumber = normalizeDayNumber(day)
      const order = (counts.get(item.day_id) ?? 0) + 1
      counts.set(item.day_id, order)
      if (!hasCoordinates(item)) return []
      const active = !params.activeDayId || params.activeDayId === item.day_id
      // On the small map the points of the other days would cover this one.
      if (params.isPlain && !active) return []
      const ring = active && item.id === params.nextItemId
      const past =
        next && item.day_id === next.day_id && compareStops(item, next) < 0
      const numbered = active && (ring || !near || near.has(item.id))
      const sign = ring ? 'next' : past ? 'past' : 'stop'
      const kind = params.isPlain ? 'plain' : stopSign(item)
      const point = active ? 'tabiki-point' : 'tabiki-dot'

      return {
        type: 'Feature',
        id: item.id,
        geometry: {
          type: 'Point',
          coordinates: [item.location.lng, item.location.lat],
        },
        properties: {
          itemId: item.id,
          dayId: item.day_id,
          dayNumber: itemDayNumber,
          dayLabel: dayLabel(day),
          itemName: item.name,
          itemType: item.type,
          itemCategory: item.category ?? '',
          locationName: item.location.name,
          locationAddress: item.location.address ?? '',
          order,
          active,
          numbered,
          next: ring,
          sign: numbered ? `tabiki-${sign}-${kind}` : point,
          iconOffset: [ring ? 12 : 10, 0],
          numberOffset: [0, 0],
        },
      }
    })

  return {
    type: 'FeatureCollection',
    features,
  }
}

function isMarkerSource(source: unknown): source is GeoJSONSource {
  return Boolean(source && typeof source === 'object' && 'setData' in source)
}

// GeoJSON supplies pairs when drawing. A rendered feature query encodes them
// as strings, so use the original point for the query's layout evaluation.
function offset(key: string): ExpressionSpecification {
  const value: ExpressionSpecification = ['get', key]
  return [
    'case',
    ['==', ['typeof', value], 'string'],
    ['literal', [0, 0]],
    ['array', 'number', 2, value],
  ]
}

export function useMarkerLayer(options: MarkerLayerOptions) {
  const sourceId = options.sourceId ?? DEFAULT_SOURCE_ID
  const clusterLayerId = options.clusterLayerId ?? CLUSTER_LAYER_ID
  const clusterCountLayerId =
    options.clusterCountLayerId ?? DEFAULT_CLUSTER_COUNT_LAYER_ID
  const pinLayerId = options.pinLayerId ?? STOP_LAYER_ID
  const labelId = pinLayerId + '-name'
  const clusterMaxZoom = options.clusterMaxZoom ?? 9
  const clusterRadius = options.clusterRadius ?? 52
  const leaders = sourceId + '-leaders'
  const anchorId = pinLayerId + '-anchor'
  const lineId = pinLayerId + '-leader'
  const edgeId = lineId + '-edge'

  const itemLookup = computed(() => {
    const lookup = new Map<string, PersistedItem>()
    for (const item of toValue(options.items)) {
      lookup.set(item.id, item)
    }
    return lookup
  })

  const dayLookup = computed(() => {
    const lookup = new Map<string, PersistedDay>()
    for (const day of toValue(options.days)) {
      lookup.set(day.id, day)
    }
    return lookup
  })

  const markerCollection = computed(() =>
    buildMarkerCollection({
      items: toValue(options.items),
      days: toValue(options.days),
      nextItemId: toValue(options.nextItemId),
      nearItemIds: toValue(options.nearItemIds),
      isPlain: toValue(options.isPlain),
      activeDayId: toValue(options.activeDayId ?? null) ?? null,
    }),
  )

  let previousFeatureIds = new Set<string>()
  const sourceReady = ref(false)
  const groupLayers = [clusterLayerId, clusterCountLayerId]
  const stopLayers = [pinLayerId, anchorId]

  function getMap(): MapLibreMap | null {
    return drawable(toValue(options.map))
  }

  function clearFeatureStates(
    map: MapLibreMap,
    featureIds: ReadonlySet<string>,
  ): void {
    for (const featureId of featureIds) {
      map.removeFeatureState?.({
        source: sourceId,
        id: featureId,
      })
    }
  }

  function applyHighlightState(map: MapLibreMap): void {
    const activeDayId = toValue(options.activeDayId ?? null) ?? null
    const activeDay = activeDayId
      ? (dayLookup.value.get(activeDayId) ?? null)
      : null
    const activeDayNumber = activeDay ? activeDay.day_number : null

    const currentFeatureIds = new Set<string>()
    for (const feature of markerCollection.value.features) {
      if (feature.id == null) continue
      const featureId = String(feature.id)
      currentFeatureIds.add(featureId)
      const isActive =
        activeDayId === null || feature.properties.dayId === activeDayId
      map.setFeatureState(
        {
          source: sourceId,
          id: featureId,
        },
        {
          active: isActive,
          dimmed: !isActive,
          dayNumber: feature.properties.dayNumber,
          activeDayNumber,
        },
      )
    }

    clearFeatureStates(
      map,
      new Set(
        [...previousFeatureIds].filter((id) => !currentFeatureIds.has(id)),
      ),
    )
    previousFeatureIds = currentFeatureIds
  }

  function expandGroup({ features, target: map }: MapLayerMouseEvent) {
    const feature = features?.[0]
    if (!feature) return

    const page = feature.properties?.nextPage
    if (typeof page === 'number') {
      if (feature.properties.singleTarget) selectItem(String(feature.id))
      groupPage = page
      position(map, true)
      return
    }
    const clusterId = feature.properties?.cluster_id as number | undefined
    if (clusterId == null) return

    const source = map.getSource(sourceId)
    if (!isMarkerSource(source)) return

    void source.getClusterExpansionZoom(clusterId).then((zoom) => {
      const coordinates =
        feature.geometry.type === 'Point'
          ? (feature.geometry.coordinates as [number, number])
          : null
      if (!coordinates) return

      map.easeTo(
        {
          center: coordinates,
          zoom,
          duration: cameraDuration('orient'),
        },
        PERSON_MOVE,
      )
    })
  }

  function selectStop({ features }: MapLayerMouseEvent) {
    const feature = features?.[0]
    if (!feature?.id) return

    selectItem(String(feature.id))
  }

  function selectItem(id: string) {
    const item = itemLookup.value.get(id)
    if (!item) return

    options.onSelect?.({
      item,
      day: dayLookup.value.get(item.day_id) ?? null,
    })
  }

  let groupPage = 0
  let clustered = false
  let positioned = false

  /** Shift only the printed marks. The source and every card keep the true coordinates. */
  function position(map: MapLibreMap, changed = false) {
    const source = map.getSource(sourceId)
    const lines = map.getSource(leaders)
    if (!isMarkerSource(source) || !isMarkerSource(lines)) return
    const data = markerCollection.value
    const group = !toValue(options.activeDayId)
    if (clustered !== group) {
      clustered = group
      source.setClusterOptions({ cluster: group })
    }
    const canvas = map.getCanvas()
    const { bottom = 0 } = map.getPadding()
    const credit = map
      .getContainer()
      .querySelector<HTMLElement>('.maplibregl-ctrl-attrib')
    const shifts: ReturnType<typeof placeNumbers> =
      clustered && map.getZoom() < clusterMaxZoom + 1
        ? new Map()
        : placeNumbers(
            data.features
              .filter((f) => f.properties.numbered)
              .map(({ geometry, properties }) => {
                const { x, y } = map.project(
                  geometry.coordinates as [number, number],
                )
                return { id: properties.itemId, next: properties.next, x, y }
              }),
            {
              width: canvas.clientWidth,
              height: canvas.clientHeight - bottom,
              creditHeight: credit?.offsetHeight,
              corner: toValue(options.coveredCorner),
              isPlain: toValue(options.isPlain),
            },
            groupPage,
          )
    const groupIds = new Set(
      [...shifts.values()].flatMap((shift) => shift.group ?? []),
    )
    if (!groupIds.size) groupPage = 0
    const connectors: FeatureCollection<Point | LineString> = {
      type: 'FeatureCollection',
      features: [],
    }
    const features = data.features.map((feature) => {
      const delta = shifts.get(feature.properties.itemId)
      if (delta?.group) {
        // Centre two stacked discs above the word "stops" in one target.
        const dx = delta.x + (feature.properties.next ? 12 : 10)
        const dy = delta.y - 6
        return {
          ...feature,
          properties: {
            ...feature.properties,
            overflowCount: delta.group.length,
            nextPage: delta.nextPage,
            singleTarget: shifts.size === 1,
            shiftX: dx,
            shiftY: dy,
            iconOffset: [dx, dy],
            numberOffset: [(dx - 1.5) / 15, (dy + 1.5) / 15],
            labelOffset: [dx / 13, (dy + 22) / 13],
          },
        }
      }
      if (groupIds.has(feature.properties.itemId))
        return {
          ...feature,
          properties: { ...feature.properties, hidden: true },
        }
      if (!delta || Math.hypot(delta.x, delta.y) < 1) return feature
      const at = feature.geometry.coordinates as [number, number]
      const { x, y } = map.project(at)
      const end = map.unproject([x + delta.x, y + delta.y]).toArray()
      connectors.features.push(
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: [at, end] },
        },
        {
          type: 'Feature',
          properties: { itemId: feature.properties.itemId },
          geometry: feature.geometry,
        },
      )
      return {
        ...feature,
        properties: {
          ...feature.properties,
          shiftX: delta.x,
          shiftY: delta.y,
          iconOffset: [delta.x + (feature.properties.next ? 12 : 10), delta.y],
          numberOffset: [delta.x / 15, delta.y / 15],
        },
      }
    })
    const shifted = groupIds.size > 0 || connectors.features.length > 0
    if (changed || positioned || shifted) {
      source.setData({ ...data, features })
      lines.setData(connectors)
    }
    positioned = shifted
  }

  function reposition() {
    const map = getMap()
    if (map) position(map)
  }

  function ensureSource(map: MapLibreMap): void {
    groupPage = 0
    if (isMarkerSource(map.getSource(sourceId))) {
      position(map, true)
      applyHighlightState(map)
      return
    }

    const empty = { type: 'FeatureCollection' as const, features: [] }
    map.addSource(leaders, {
      type: 'geojson',
      data: empty,
      promoteId: 'itemId',
    })
    map.addSource(sourceId, {
      type: 'geojson',
      data: empty,
      promoteId: 'itemId',
      cluster: false,
      clusterRadius,
      clusterMaxZoom,
    })
    clustered = false
    const local = !!map.getLayer('paper')
    const font = local ? [TITLE_FONT, 'sans-serif'] : [ONLINE_MAP_FONT]
    const overflow: ExpressionSpecification = ['has', 'overflowCount']
    const cluster: ExpressionSpecification = [
      'any',
      ['has', 'point_count'],
      overflow,
    ]
    const individual: ExpressionSpecification = [
      'all',
      ['!', cluster],
      ['!', ['has', 'hidden']],
    ]
    for (const [id, width, color, dark] of [
      [edgeId, 3, DAY_MAP.bg, DARK_MAP.bg],
      [lineId, 1, DAY_MAP.quiet, DARK_MAP.quiet],
    ] as const) {
      map.addLayer({
        id,
        type: 'line',
        source: leaders,
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: { 'line-width': width, 'line-color': color },
        metadata: { night: { 'line-color': dark } },
      })
    }
    // A symbol reserves label space at the address as well as at its number.
    map.addLayer({
      id: anchorId,
      type: 'symbol',
      source: leaders,
      filter: ['==', ['geometry-type'], 'Point'],
      layout: {
        'icon-image': 'tabiki-address',
        'icon-allow-overlap': true,
      },
    })

    // Place names yield to stop numbers and the handwritten loop.
    if (local)
      map.addLayer({
        id: labelId,
        type: 'symbol',
        source: sourceId,
        filter: [
          'all',
          individual,
          ['get', 'numbered'],
          ['any', ['get', 'next'], ['>=', ['zoom'], 14]],
        ],
        layout: {
          'text-field': [
            'case',
            ['==', ['get', 'locationName'], ''],
            ['get', 'itemName'],
            ['get', 'locationName'],
          ],
          'text-font': font,
          'text-size': 15,
          'text-max-width': 6,
          // The pictogram sits to the right of the number. Leave room for both.
          'text-variable-anchor-offset': [
            'left',
            [3.5, 0],
            'right',
            [-2, 0],
            'top',
            [0, 2],
            'bottom',
            [0, -2],
          ],
          'text-padding': 4,
        },
        paint: {
          'text-color': DAY_MAP.ink,
          'text-halo-color': DAY_MAP.bg,
          'text-halo-width': 2,
        },
        metadata: {
          night: { 'text-color': DARK_MAP.ink, 'text-halo-color': DARK_MAP.bg },
        },
      })
    map.addLayer({
      id: clusterLayerId,
      type: 'symbol',
      source: sourceId,
      filter: cluster,
      layout: {
        'icon-image': 'tabiki-stack',
        'icon-allow-overlap': true,
        'icon-offset': [
          'case',
          overflow,
          offset('iconOffset'),
          ['literal', [0, 0]],
        ],
        'text-field': [
          'to-string',
          ['coalesce', ['get', 'overflowCount'], ['get', 'point_count']],
        ],
        'text-offset': [
          'case',
          overflow,
          offset('numberOffset'),
          ['literal', [-0.1, 0.1]],
        ],
        'text-size': [
          'step',
          ['coalesce', ['get', 'overflowCount'], ['get', 'point_count']],
          15,
          100,
          13,
        ],
        'text-font': font,
        'text-allow-overlap': true,
      },
      paint: { 'text-color': DAY_MAP.bg },
      metadata: { night: { 'text-color': DARK_MAP.bg } },
    })
    map.addLayer({
      id: clusterCountLayerId,
      type: 'symbol',
      source: sourceId,
      filter: cluster,
      layout: {
        'text-field': 'stops',
        'text-font': font,
        'text-size': 13,
        'text-offset': [
          'case',
          overflow,
          offset('labelOffset'),
          ['literal', [0, 1.75]],
        ],
        'text-allow-overlap': true,
      },
      paint: {
        'text-color': DAY_MAP.ink,
        'text-halo-color': DAY_MAP.bg,
        'text-halo-width': 2,
      },
      metadata: {
        night: { 'text-color': DARK_MAP.ink, 'text-halo-color': DARK_MAP.bg },
      },
    })
    map.addLayer({
      id: pinLayerId,
      type: 'symbol',
      source: sourceId,
      filter: individual,
      layout: {
        'symbol-sort-key': [
          'case',
          ['get', 'next'],
          3,
          ['get', 'numbered'],
          2,
          ['get', 'active'],
          1,
          0,
        ],
        'icon-image': ['get', 'sign'],
        'icon-allow-overlap': true,
        'icon-offset': [
          'case',
          ['get', 'numbered'],
          offset('iconOffset'),
          ['literal', [0, 0]],
        ],
        'text-field': [
          'case',
          ['get', 'numbered'],
          ['to-string', ['get', 'order']],
          '',
        ],
        'text-size': 15,
        'text-font': font,
        'text-allow-overlap': true,
        'text-offset': offset('numberOffset'),
      },
      paint: {
        'text-color': DAY_MAP.bg,
        'icon-opacity': [
          'case',
          ['boolean', ['feature-state', 'dimmed'], false],
          0.55,
          1,
        ],
      },
      metadata: { night: { 'text-color': DARK_MAP.bg } },
    })

    position(map, true)
    sourceReady.value = true
    map.on('click', groupLayers, expandGroup)
    map.on('click', stopLayers, selectStop)
    map.on('moveend', reposition)
    applyHighlightState(map)
  }
  function destroy(): void {
    const map = getMap()
    if (!map) return

    map.off('click', groupLayers, expandGroup)
    map.off('click', stopLayers, selectStop)
    map.off('moveend', reposition)
    for (const id of [
      labelId,
      clusterCountLayerId,
      clusterLayerId,
      pinLayerId,
      edgeId,
      lineId,
      anchorId,
    ])
      if (map.getLayer(id)) map.removeLayer(id)
    for (const id of [sourceId, leaders])
      if (map.getSource(id)) map.removeSource(id)

    previousFeatureIds = new Set()
    sourceReady.value = false
  }

  watch(
    () =>
      [
        toValue(options.map),
        markerCollection.value,
        toValue(options.coveredCorner),
      ] as const,
    () => {
      const map = getMap()
      if (!map) return
      ensureSource(map)
    },
    { immediate: true },
  )

  onScopeDispose(() => {
    destroy()
  })

  return {
    sourceId,
    clusterLayerId,
    clusterCountLayerId,
    pinLayerId,
    markerCollection,
    sourceReady: computed(() => sourceReady.value),
    destroy,
    refresh: () => {
      const map = getMap()
      if (!map) return
      ensureSource(map)
    },
    setActiveDayId: () => {
      const map = getMap()
      if (!map) return
      applyHighlightState(map)
    },
  }
}
