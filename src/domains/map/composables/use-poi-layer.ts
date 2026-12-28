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
  ExpressionSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
  MapGeoJSONFeature,
} from 'maplibre-gl'
import type { FeatureCollection, Point } from 'geojson'
import { ONLINE_MAP_FONT } from '@/domains/map/services/saved-style'
import { TITLE_FONT } from '@/domains/map/services/atlas'
import type {
  PersistedPin,
  PoiEnrichment,
  PoiTip,
} from '@/domains/map/models/persisted'
import { POI_LAYER_ID } from '@/domains/map/utils/layer-ids'
import { drawable } from '@/domains/map/utils/drawing-memory'
import { DARK_MAP, DAY_MAP } from '@/styles/map-inks'

export interface PoiLayerSelection {
  readonly pin: PersistedPin
  readonly enrichment: PoiEnrichment | null
  readonly tips: readonly PoiTip[]
}

export interface PoiLayerOptions {
  readonly map: MaybeRefOrGetter<MapLibreMap | null>
  readonly pins: MaybeRefOrGetter<readonly PersistedPin[]>
  readonly activePinId?: MaybeRefOrGetter<string | null>
  readonly sourceId?: string
  readonly circleLayerId?: string
  readonly labelLayerId?: string
  readonly onSelect?: (selection: PoiLayerSelection) => void
}

interface PoiFeatureProperties {
  readonly pinId: string
  readonly tripId: string
  readonly source: PersistedPin['source']
  readonly name: string
  readonly address: string
  readonly placeId: string
  readonly category: string
  readonly hasEnrichment: boolean
}

interface PoiFeature {
  readonly type: 'Feature'
  readonly id: string
  readonly geometry: {
    readonly type: 'Point'
    readonly coordinates: [number, number]
  }
  readonly properties: PoiFeatureProperties
}

const DEFAULT_SOURCE_ID = 'trkip-poi-pins'
const DEFAULT_LABEL_LAYER_ID = 'trkip-poi-pins-label'

function hasCoordinates(pin: PersistedPin): pin is PersistedPin & {
  readonly location: PersistedPin['location'] & {
    readonly lat: number
    readonly lng: number
  }
} {
  return isPoint(pin.location)
}

/** A found place is an open ring, and the chosen one is full. */
function whenChosen<T extends string | number>(
  chosen: T,
  other: T,
): ExpressionSpecification {
  return [
    'case',
    ['boolean', ['feature-state', 'chosen'], false],
    chosen,
    other,
  ]
}

function getLabel(pin: PersistedPin): string {
  return (
    pin.poi_data?.name?.trim() ||
    pin.location.name?.trim() ||
    pin.location.address?.trim() ||
    'Place'
  )
}

function getAddress(pin: PersistedPin): string {
  return pin.location.address?.trim() ?? ''
}

function getPlaceId(pin: PersistedPin): string {
  return pin.poi_data?.fsq_id ?? pin.location.place_id ?? ''
}

export function buildPoiPinCollection(params: {
  readonly pins: readonly PersistedPin[]
  readonly activePinId: string | null
}): FeatureCollection<Point, PoiFeatureProperties> {
  const features: PoiFeature[] = params.pins
    .filter(hasCoordinates)
    .filter((pin) => pin.source === 'poi' || pin.source === 'itinerary')
    .map((pin) => ({
      type: 'Feature',
      id: pin.id,
      geometry: {
        type: 'Point',
        coordinates: [pin.location.lng, pin.location.lat],
      },
      properties: {
        pinId: pin.id,
        tripId: pin.trip_id,
        source: pin.source,
        name: getLabel(pin),
        address: getAddress(pin),
        placeId: getPlaceId(pin),
        category:
          pin.poi_data?.categories[0]?.name ??
          pin.location.address?.trim() ??
          '',
        hasEnrichment: pin.poi_data !== null,
      },
    }))

  return {
    type: 'FeatureCollection',
    features,
  }
}

function isPoiSource(source: unknown): source is GeoJSONSource {
  return Boolean(source && typeof source === 'object' && 'setData' in source)
}

export function usePoiLayer(options: PoiLayerOptions) {
  const sourceId = options.sourceId ?? DEFAULT_SOURCE_ID
  const circleLayerId = options.circleLayerId ?? POI_LAYER_ID
  const labelLayerId = options.labelLayerId ?? DEFAULT_LABEL_LAYER_ID

  const pinLookup = computed(() => {
    const lookup = new Map<string, PersistedPin>()
    for (const pin of toValue(options.pins)) {
      lookup.set(pin.id, pin)
    }
    return lookup
  })

  const collection = computed(() =>
    buildPoiPinCollection({
      pins: toValue(options.pins),
      activePinId: toValue(options.activePinId ?? null) ?? null,
    }),
  )

  const selectedPin = ref<PersistedPin | null>(null)
  let previousFeatureIds = new Set<string>()
  let circleHandler: ((event: unknown) => void) | null = null
  let labelHandler: ((event: unknown) => void) | null = null

  function getMap(): MapLibreMap | null {
    return drawable(toValue(options.map))
  }

  function clearFeatureStates(
    map: MapLibreMap,
    featureIds: ReadonlySet<string>,
  ) {
    for (const featureId of featureIds) {
      map.removeFeatureState?.({
        source: sourceId,
        id: featureId,
      })
    }
  }

  function applySelectionState(map: MapLibreMap): void {
    const activePinId = toValue(options.activePinId ?? null) ?? null
    const currentFeatureIds = new Set<string>()

    for (const feature of collection.value.features) {
      if (feature.id == null) continue
      const featureId = String(feature.id)
      currentFeatureIds.add(featureId)

      map.setFeatureState(
        { source: sourceId, id: featureId },
        { chosen: feature.id === activePinId },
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
    if (circleHandler) {
      map.off('click', circleLayerId, circleHandler)
    }
    if (labelHandler) {
      map.off('click', labelLayerId, labelHandler)
    }

    circleHandler = (event: unknown) => {
      const candidate = event as { features?: readonly MapGeoJSONFeature[] }
      const feature = candidate.features?.[0]
      if (!feature?.id) return

      const pin = pinLookup.value.get(String(feature.id))
      if (!pin) return

      selectedPin.value = pin
      options.onSelect?.({
        pin,
        enrichment: pin.poi_data ?? null,
        tips: pin.poi_data?.tips ?? [],
      })
    }

    labelHandler = circleHandler
    map.on('click', circleLayerId, circleHandler)
    map.on('click', labelLayerId, labelHandler)
  }

  function ensureSource(map: MapLibreMap): void {
    const existing = map.getSource(sourceId)
    const data = collection.value

    if (isPoiSource(existing)) {
      existing.setData(data)
      applySelectionState(map)
      return
    }

    if (existing) {
      if (map.getLayer(circleLayerId)) {
        map.removeLayer(circleLayerId)
      }
      if (map.getLayer(labelLayerId)) {
        map.removeLayer(labelLayerId)
      }
      map.removeSource(sourceId)
    }

    map.addSource(sourceId, {
      type: 'geojson',
      data,
      // MapLibre drops a text id, so taps and colours need this property.
      promoteId: 'pinId',
    })

    map.addLayer({
      id: circleLayerId,
      type: 'circle',
      source: sourceId,
      paint: {
        'circle-color': DAY_MAP.pen,
        'circle-opacity': whenChosen(1, 0),
        'circle-radius': 7,
        'circle-stroke-color': whenChosen(DAY_MAP.pen, DAY_MAP.ink),
        'circle-stroke-width': 2,
      },
      metadata: {
        night: {
          'circle-color': DARK_MAP.pen,
          'circle-stroke-color': whenChosen(DARK_MAP.pen, DARK_MAP.ink),
        },
      },
    })

    map.addLayer({
      id: labelLayerId,
      type: 'symbol',
      source: sourceId,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': map.getLayer('paper')
          ? [TITLE_FONT, 'sans-serif']
          : [ONLINE_MAP_FONT],
        'text-size': 15,
        'text-max-width': 8,
        'text-offset': [0, 0.9],
        'text-anchor': 'top',
        'text-allow-overlap': false,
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

    bindInteractions(map)
    applySelectionState(map)
  }

  function destroy(): void {
    const map = getMap()
    if (!map) return

    if (circleHandler) {
      map.off('click', circleLayerId, circleHandler)
      circleHandler = null
    }
    if (labelHandler) {
      map.off('click', labelLayerId, labelHandler)
      labelHandler = null
    }

    if (map.getLayer(labelLayerId)) {
      map.removeLayer(labelLayerId)
    }
    if (map.getLayer(circleLayerId)) {
      map.removeLayer(circleLayerId)
    }
    if (map.getSource(sourceId)) {
      map.removeSource(sourceId)
    }

    previousFeatureIds = new Set()
  }

  watch(
    () =>
      [
        toValue(options.map),
        collection.value,
        toValue(options.activePinId ?? null),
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
    selectedPin,
    collection,
    destroy,
  }
}
