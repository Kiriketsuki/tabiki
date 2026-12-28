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
  GeoJSONSource,
  Map as MapLibreMap,
  MapGeoJSONFeature,
} from 'maplibre-gl'
import type { FeatureCollection, Point } from 'geojson'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { PERSON_MOVE } from '@/domains/map/utils/person-move'
import { getDayColour } from '@/domains/map/utils/day-colours'
import { MAP_FONT, ONLINE_MAP_FONT } from '@/domains/map/services/saved-style'
import { CLUSTER_LAYER_ID, STOP_LAYER_ID } from '@/domains/map/utils/layer-ids'
import { CLUSTER_RADII_PX } from '@/domains/map/utils/stop-groups'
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
  readonly sourceId?: string
  readonly clusterLayerId?: string
  readonly clusterCountLayerId?: string
  readonly pinLayerId?: string
  readonly clusterMaxZoom?: number
  readonly clusterRadius?: number
  readonly onSelect?: (selection: MarkerLayerSelection) => void
}

interface MarkerFeatureProperties {
  readonly itemId: string
  readonly dayId: string
  readonly dayNumber: number
  readonly dayLabel: string
  readonly itemName: string
  readonly itemType: string
  readonly itemCategory: string
  readonly locationName: string
  readonly locationAddress: string
  readonly colour: string
}

interface MarkerFeature {
  type: 'Feature'
  id: string
  readonly geometry: {
    type: 'Point'
    coordinates: [number, number]
  }
  properties: MarkerFeatureProperties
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
}): FeatureCollection<Point, MarkerFeatureProperties> {
  const dayMap = getDayMap(params.days)

  const features = params.items
    .filter(hasCoordinates)
    .map<MarkerFeature>((item) => {
      const day = dayMap.get(item.day_id) ?? null
      const itemDayNumber = normalizeDayNumber(day)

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
          colour: getDayColour(Math.max(0, itemDayNumber - 1)),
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

export function useMarkerLayer(options: MarkerLayerOptions) {
  const sourceId = options.sourceId ?? DEFAULT_SOURCE_ID
  const clusterLayerId = options.clusterLayerId ?? CLUSTER_LAYER_ID
  const clusterCountLayerId =
    options.clusterCountLayerId ?? DEFAULT_CLUSTER_COUNT_LAYER_ID
  const pinLayerId = options.pinLayerId ?? STOP_LAYER_ID
  const labelId = pinLayerId + '-name'
  const clusterMaxZoom = options.clusterMaxZoom ?? 9
  const clusterRadius = options.clusterRadius ?? 40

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
      activeDayId: toValue(options.activeDayId ?? null) ?? null,
    }),
  )

  let previousFeatureIds = new Set<string>()
  const sourceReady = ref(false)
  let clusterHandler: ((event: unknown) => void) | null = null
  let pinHandler: ((event: unknown) => void) | null = null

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

  function bindInteractions(map: MapLibreMap): void {
    if (clusterHandler) {
      map.off('click', clusterLayerId, clusterHandler)
    }
    if (pinHandler) {
      map.off('click', pinLayerId, pinHandler)
    }

    clusterHandler = (event: unknown) => {
      const candidate = event as {
        point?: { x: number; y: number }
        features?: readonly MapGeoJSONFeature[]
      }
      const feature = candidate.features?.[0]
      if (!feature) return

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

    pinHandler = (event: unknown) => {
      const candidate = event as {
        features?: readonly MapGeoJSONFeature[]
      }
      const feature = candidate.features?.[0]
      if (!feature?.id) return

      const item = itemLookup.value.get(String(feature.id))
      if (!item) return

      options.onSelect?.({
        item,
        day: dayLookup.value.get(item.day_id) ?? null,
      })
    }

    map.on('click', clusterLayerId, clusterHandler)
    map.on('click', pinLayerId, pinHandler)
  }

  function ensureSource(map: MapLibreMap): void {
    const existing = map.getSource(sourceId)
    const data = markerCollection.value

    if (isMarkerSource(existing)) {
      existing.setData(data)
      sourceReady.value = true
      applyHighlightState(map)
      return
    }

    if (existing) {
      if (map.getLayer(labelId)) map.removeLayer(labelId)
      if (map.getLayer(clusterLayerId)) {
        map.removeLayer(clusterLayerId)
      }
      if (map.getLayer(clusterCountLayerId)) {
        map.removeLayer(clusterCountLayerId)
      }
      if (map.getLayer(pinLayerId)) {
        map.removeLayer(pinLayerId)
      }
      map.removeSource(sourceId)
    }

    map.addSource(sourceId, {
      type: 'geojson',
      data,
      // MapLibre drops a text id, so taps and colours need this property.
      promoteId: 'itemId',
      cluster: true,
      clusterRadius,
      clusterMaxZoom,
    })

    map.addLayer({
      id: clusterLayerId,
      type: 'circle',
      source: sourceId,
      filter: ['has', 'point_count'],
      paint: {
        'circle-color': '#0f172a',
        'circle-opacity': 0.82,
        'circle-radius': [
          'step',
          ['get', 'point_count'],
          CLUSTER_RADII_PX[0],
          10,
          CLUSTER_RADII_PX[1],
          25,
          CLUSTER_RADII_PX[2],
        ],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
    })

    const local = !!map.getLayer('paper') || !!map.getSource('overview')
    map.addLayer({
      id: clusterCountLayerId,
      type: 'symbol',
      source: sourceId,
      filter: ['has', 'point_count'],
      layout: {
        'text-field': '{point_count_abbreviated}',
        'text-font': local ? [MAP_FONT, 'sans-serif'] : [ONLINE_MAP_FONT],
        'text-size': 12,
      },
      paint: {
        'text-color': '#ffffff',
      },
    })

    map.addLayer({
      id: pinLayerId,
      type: 'circle',
      source: sourceId,
      filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-color': [
          'case',
          ['boolean', ['feature-state', 'active'], false],
          ['get', 'colour'],
          '#64748b',
        ],
        'circle-opacity': [
          'case',
          ['boolean', ['feature-state', 'active'], false],
          1,
          0.34,
        ],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 6, 14, 9],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-opacity': [
          'case',
          ['boolean', ['feature-state', 'active'], false],
          0.95,
          0.45,
        ],
        'circle-stroke-width': 2,
      },
    })

    if (local)
      map.addLayer({
        id: labelId,
        type: 'symbol',
        source: sourceId,
        filter: ['!', ['has', 'point_count']],
        layout: {
          'text-field': [
            'case',
            ['==', ['get', 'locationName'], ''],
            ['get', 'itemName'],
            ['get', 'locationName'],
          ],
          'text-font': [MAP_FONT, 'sans-serif'],
          'text-size': 16,
          'text-offset': [0, 1],
          'text-anchor': 'top',
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#392a20',
          'text-halo-color': '#faf4e7',
          'text-halo-width': 2,
        },
      })
    sourceReady.value = true
    bindInteractions(map)
    applyHighlightState(map)
  }

  function destroy(): void {
    const map = getMap()
    if (!map) return

    if (clusterHandler) {
      map.off('click', clusterLayerId, clusterHandler)
      clusterHandler = null
    }
    if (pinHandler) {
      map.off('click', pinLayerId, pinHandler)
      pinHandler = null
    }

    if (map.getLayer(labelId)) map.removeLayer(labelId)
    if (map.getLayer(clusterCountLayerId)) {
      map.removeLayer(clusterCountLayerId)
    }
    if (map.getLayer(clusterLayerId)) {
      map.removeLayer(clusterLayerId)
    }
    if (map.getLayer(pinLayerId)) {
      map.removeLayer(pinLayerId)
    }
    if (map.getSource(sourceId)) {
      map.removeSource(sourceId)
    }

    previousFeatureIds = new Set()
    sourceReady.value = false
  }

  watch(
    () =>
      [
        toValue(options.map),
        markerCollection.value,
        toValue(options.activeDayId ?? null),
      ] as const,
    () => {
      const map = getMap()
      if (!map) return
      ensureSource(map)
    },
    { immediate: true, deep: true },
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
