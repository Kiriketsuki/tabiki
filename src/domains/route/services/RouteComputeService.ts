import { isStorageFull } from '@/shared/db/storage-full'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDestination } from '@/domains/trip/models/persisted'
import {
  makeRouteId,
  type PersistedRoute,
  type RouteGap,
  type RouteGapReason,
  type TransitMode,
} from '@/domains/route/models/persisted'
import type { Location } from '@/lib/trkip-format/types/day'
import {
  HaversineService,
  type Coordinates,
} from '@/domains/route/services/HaversineService'
import { GeocodingService } from '@/domains/route/services/GeocodingService'
import {
  OrsClient,
  type OrsRouteMode,
} from '@/domains/route/services/OrsClient'
import { TransitClassifier } from '@/domains/route/services/TransitClassifier'

export interface RouteCandidate {
  readonly trip_id: string
  readonly from_day_id: string
  readonly to_day_id: string
  readonly from_item: PersistedItem
  readonly to_item: PersistedItem
  readonly cross_day: boolean
  readonly transport_items: readonly PersistedItem[]
}

export interface RouteComputeDependencies {
  readonly haversine?: HaversineService
  readonly geocoding?: Pick<
    GeocodingService,
    'needsGeocoding' | 'hasLocationData' | 'geocodeItem'
  >
  readonly ors?: Pick<OrsClient, 'directions' | 'hasApiKey'>
  readonly classifier?: TransitClassifier
  readonly itemRepository?: {
    updateLocation(itemId: string, location: Location): Promise<PersistedItem>
  }
  readonly isOnline?: () => boolean
}

export type RouteComputeResult =
  | {
      readonly kind: 'route'
      readonly route: PersistedRoute
      readonly updated_items: readonly PersistedItem[]
    }
  | {
      readonly kind: 'gap'
      readonly gap: RouteGap
      readonly updated_items: readonly PersistedItem[]
    }

interface ResolvedItem {
  readonly item: PersistedItem
  readonly coordinates: Coordinates | null
  readonly geocodingAttempted: boolean
  readonly hadLocationData: boolean
  readonly updated: boolean
}

const ORS_SUPPORTED_MODES = new Set<TransitMode>(['walk', 'drive', 'cycle'])

function defaultIsOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

function destinationFocus(
  destinations: readonly PersistedDestination[],
): Coordinates | undefined {
  if (destinations.length === 0) return undefined

  const totals = destinations.reduce(
    (accumulator, destination) => ({
      lat: accumulator.lat + destination.lat,
      lng: accumulator.lng + destination.lng,
    }),
    { lat: 0, lng: 0 },
  )

  return {
    lat: totals.lat / destinations.length,
    lng: totals.lng / destinations.length,
  }
}

export class RouteComputeService {
  readonly #haversine: HaversineService
  readonly #geocoding: Pick<
    GeocodingService,
    'needsGeocoding' | 'hasLocationData' | 'geocodeItem'
  >
  readonly #ors: Pick<OrsClient, 'directions' | 'hasApiKey'>
  readonly #classifier: TransitClassifier
  readonly #itemRepository?: {
    updateLocation(itemId: string, location: Location): Promise<PersistedItem>
  }
  readonly #isOnline: () => boolean

  constructor(dependencies: RouteComputeDependencies = {}) {
    this.#haversine = dependencies.haversine ?? new HaversineService()
    this.#geocoding = dependencies.geocoding ?? new GeocodingService()
    this.#ors = dependencies.ors ?? new OrsClient()
    this.#classifier = dependencies.classifier ?? new TransitClassifier()
    this.#itemRepository = dependencies.itemRepository
    this.#isOnline = dependencies.isOnline ?? defaultIsOnline
  }

  async computeRoute(params: {
    readonly candidate: RouteCandidate
    readonly destinations?: readonly PersistedDestination[]
    readonly existingRoute?: PersistedRoute | null
  }): Promise<RouteComputeResult> {
    const focus = destinationFocus(params.destinations ?? [])
    const from = await this.#resolveItem(params.candidate.from_item, focus)
    const to = await this.#resolveItem(params.candidate.to_item, focus)

    const updatedItems = [from, to]
      .filter((resolved) => resolved.updated)
      .map((resolved) => resolved.item)

    if (!from.coordinates || !to.coordinates) {
      return {
        kind: 'gap',
        gap: {
          id: makeRouteId(
            params.candidate.trip_id,
            params.candidate.from_item.id,
            params.candidate.to_item.id,
          ),
          trip_id: params.candidate.trip_id,
          from_item_id: params.candidate.from_item.id,
          to_item_id: params.candidate.to_item.id,
          from_day_id: params.candidate.from_day_id,
          to_day_id: params.candidate.to_day_id,
          from_item_name: params.candidate.from_item.name,
          to_item_name: params.candidate.to_item.name,
          cross_day: params.candidate.cross_day,
          reason: this.#gapReason(from, to),
        },
        updated_items: updatedItems,
      }
    }

    const straightLineDistance = this.#haversine.distanceMeters(
      from.coordinates,
      to.coordinates,
    )
    const mode = params.existingRoute?.mode_override
      ? params.existingRoute.mode
      : this.#classifier.classify(
          straightLineDistance,
          params.candidate.transport_items,
        )

    const detailed = await this.#computeDetailedRoute(
      mode,
      from.coordinates,
      to.coordinates,
    )

    const now = new Date().toISOString()
    return {
      kind: 'route',
      route: {
        id: makeRouteId(
          params.candidate.trip_id,
          params.candidate.from_item.id,
          params.candidate.to_item.id,
        ),
        trip_id: params.candidate.trip_id,
        from_item_id: params.candidate.from_item.id,
        to_item_id: params.candidate.to_item.id,
        from_day_id: params.candidate.from_day_id,
        to_day_id: params.candidate.to_day_id,
        mode,
        mode_override: params.existingRoute?.mode_override ?? false,
        distance_m: detailed.distance_m,
        duration_s: detailed.duration_s,
        geometry: detailed.geometry,
        source: detailed.source,
        cross_day: params.candidate.cross_day,
        stale: false,
        created_at: params.existingRoute?.created_at ?? now,
        updated_at: now,
      },
      updated_items: updatedItems,
    }
  }

  async #resolveItem(
    item: PersistedItem,
    focus?: Coordinates,
  ): Promise<ResolvedItem> {
    const lat = item.location?.lat
    const lng = item.location?.lng
    const hadLocationData = this.#geocoding.hasLocationData(item)

    if (
      typeof lat === 'number' &&
      isFinite(lat) &&
      typeof lng === 'number' &&
      isFinite(lng)
    ) {
      return {
        item,
        coordinates: { lat, lng },
        geocodingAttempted: false,
        hadLocationData,
        updated: false,
      }
    }

    if (!this.#geocoding.needsGeocoding(item)) {
      return {
        item,
        coordinates: null,
        geocodingAttempted: false,
        hadLocationData,
        updated: false,
      }
    }

    if (!this.#isOnline() || !this.#ors.hasApiKey) {
      return {
        item,
        coordinates: null,
        geocodingAttempted: false,
        hadLocationData,
        updated: false,
      }
    }

    try {
      const location = await this.#geocoding.geocodeItem(item, focus)
      if (!location || location.lat == null || location.lng == null) {
        return {
          item,
          coordinates: null,
          geocodingAttempted: true,
          hadLocationData,
          updated: false,
        }
      }

      const persisted = this.#itemRepository
        ? await this.#itemRepository.updateLocation(item.id, location)
        : {
            ...item,
            location,
          }

      return {
        item: persisted,
        coordinates: {
          lat: location.lat,
          lng: location.lng,
        },
        geocodingAttempted: true,
        hadLocationData,
        updated: true,
      }
    } catch (error) {
      if (isStorageFull(error)) throw error
      console.debug(
        '[RouteCompute] geocoding failed for item %s: %o',
        item.id,
        error,
      )
      return {
        item,
        coordinates: null,
        geocodingAttempted: true,
        hadLocationData,
        updated: false,
      }
    }
  }

  async #computeDetailedRoute(
    mode: TransitMode,
    from: Coordinates,
    to: Coordinates,
  ): Promise<{
    readonly distance_m: number
    readonly duration_s: number
    readonly geometry: PersistedRoute['geometry']
    readonly source: PersistedRoute['source']
  }> {
    const fallbackDistance = this.#haversine.distanceMeters(from, to)
    const fallback = {
      distance_m: fallbackDistance,
      duration_s: this.#haversine.estimateDurationSeconds(
        fallbackDistance,
        mode,
      ),
      geometry: null,
      source: 'haversine' as const,
    }

    if (!this.#isOnline()) {
      return fallback
    }

    if (!ORS_SUPPORTED_MODES.has(mode) || !this.#ors.hasApiKey) {
      return fallback
    }

    try {
      const result = await this.#ors.directions({
        from,
        to,
        mode: mode as OrsRouteMode,
      })

      return {
        ...result,
        source: 'ors',
      }
    } catch (error) {
      console.debug(
        '[RouteCompute] ORS directions failed, using haversine fallback: %o',
        error,
      )
      return fallback
    }
  }

  #gapReason(from: ResolvedItem, to: ResolvedItem): RouteGapReason {
    const fromMissing = !from.coordinates
    const toMissing = !to.coordinates

    // Geocoding failed only when real location data was provided but ORS
    // could not resolve it. Name-only fallback queries (item.name without
    // address/location) indicate missing location data, not a geocoding failure.
    const fromGeocodingFailed =
      fromMissing && from.geocodingAttempted && from.hadLocationData
    const toGeocodingFailed =
      toMissing && to.geocodingAttempted && to.hadLocationData

    if (fromGeocodingFailed || toGeocodingFailed) {
      return 'geocoding_failed'
    }
    if (fromMissing && toMissing) {
      return 'missing_both_coordinates'
    }
    if (fromMissing) {
      return 'missing_from_coordinates'
    }
    return 'missing_to_coordinates'
  }
}
