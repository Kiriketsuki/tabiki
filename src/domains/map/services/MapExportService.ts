import type {
  MapPin,
  MapPoiEnrichment,
  MapTileRegion,
  TripMapBlock,
} from '@/lib/trkip-format/types/common'
import type { PersistedPin } from '@/domains/map/models/persisted'
import type { TileRegion } from '@/domains/map/models/tile-region'
import { readMap } from '@/domains/trip-data/mappers/readable-blocks'
import { TILE_STORAGE_KEY } from '@/domains/map/stores/use-tile-manager'

export interface MapExportPayload {
  readonly pins: readonly PersistedPin[]
  readonly tileRegions: readonly TileRegion[]
  readonly poiCache?: Readonly<Record<string, MapPoiEnrichment>>
}

function clonePin(pin: MapPin): MapPin {
  return {
    ...pin,
    location: {
      ...pin.location,
    },
    poi_data: pin.poi_data
      ? {
          ...pin.poi_data,
          categories: [...pin.poi_data.categories],
          ...(pin.poi_data.tips ? { tips: [...pin.poi_data.tips] } : {}),
        }
      : null,
  }
}

function cloneTileRegion(region: MapTileRegion): MapTileRegion {
  return {
    ...region,
    bbox: [...region.bbox] as [number, number, number, number],
  }
}

function clonePoiCache(
  cache: Readonly<Record<string, MapPoiEnrichment>> | undefined,
): Record<string, MapPoiEnrichment> {
  const next: Record<string, MapPoiEnrichment> = {}
  for (const [key, value] of Object.entries(cache ?? {})) {
    next[key] = {
      ...value,
      categories: [...value.categories],
      ...(value.tips ? { tips: [...value.tips] } : {}),
    }
  }
  return next
}

function readStoredTileState(): {
  readonly regions?: Record<string, Record<string, unknown>>
} | null {
  if (typeof localStorage === 'undefined') return null

  try {
    const raw = localStorage.getItem(TILE_STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as {
      readonly regions?: Record<string, Record<string, unknown>>
    }
  } catch {
    return null
  }
}

function toStoredTileRegion(
  tripId: string,
  candidate: Record<string, unknown> | undefined,
): MapTileRegion | null {
  if (!candidate) return null

  const bbox = candidate['bbox']
  if (
    !Array.isArray(bbox) ||
    bbox.length !== 4 ||
    !bbox.every((value) => typeof value === 'number' && Number.isFinite(value))
  ) {
    return null
  }

  if (
    typeof candidate['id'] !== 'string' ||
    typeof candidate['name'] !== 'string' ||
    typeof candidate['pmtilesUrl'] !== 'string' ||
    typeof candidate['zoomMin'] !== 'number' ||
    typeof candidate['zoomMax'] !== 'number' ||
    typeof candidate['bytesEstimate'] !== 'number' ||
    typeof candidate['status'] !== 'string' ||
    typeof candidate['expiresAt'] !== 'string'
  ) {
    return null
  }

  return {
    id: candidate['id'],
    trip_id: tripId,
    name: candidate['name'],
    bbox: [...bbox] as [number, number, number, number],
    zoom_min: candidate['zoomMin'],
    zoom_max: candidate['zoomMax'],
    pmtiles_url: candidate['pmtilesUrl'],
    bytes_estimate: candidate['bytesEstimate'],
    status: candidate['status'] as MapTileRegion['status'],
    downloaded_at:
      typeof candidate['downloadedAt'] === 'string'
        ? candidate['downloadedAt']
        : null,
    expires_at: candidate['expiresAt'],
  }
}

function toMapPin(pin: PersistedPin): MapPin {
  return {
    id: pin.id,
    trip_id: pin.trip_id,
    source: pin.source,
    day_id: pin.day_id,
    sort_order: pin.sort_order,
    location: {
      lat: pin.location.lat,
      lng: pin.location.lng,
      ...(pin.location.name ? { name: pin.location.name } : {}),
      ...(pin.location.address ? { address: pin.location.address } : {}),
      ...(pin.location.place_id ? { place_id: pin.location.place_id } : {}),
    },
    poi_data: pin.poi_data
      ? {
          ...pin.poi_data,
          categories: [...pin.poi_data.categories],
          ...(pin.poi_data.tips ? { tips: [...pin.poi_data.tips] } : {}),
        }
      : null,
    created_at: pin.created_at,
    updated_at: pin.updated_at,
  }
}

function toMapTileRegion(region: TileRegion): MapTileRegion {
  return {
    id: region.id,
    trip_id: region.trip_id,
    name: region.name,
    bbox: [...region.bbox] as readonly [number, number, number, number],
    zoom_min: region.zoom_min,
    zoom_max: region.zoom_max,
    pmtiles_url: region.pmtiles_url,
    bytes_estimate: region.bytes_estimate,
    status: region.status,
    downloaded_at: region.downloaded_at,
    expires_at: region.expires_at,
  }
}

function toPersistedPin(pin: MapPin, tripId: string): PersistedPin {
  return {
    id: pin.id,
    trip_id: tripId,
    source: pin.source,
    day_id: pin.day_id,
    sort_order: pin.sort_order,
    location: {
      lat: pin.location.lat,
      lng: pin.location.lng,
      ...(pin.location.name ? { name: pin.location.name } : {}),
      ...(pin.location.address ? { address: pin.location.address } : {}),
      ...(pin.location.place_id ? { place_id: pin.location.place_id } : {}),
    },
    poi_data: pin.poi_data
      ? {
          ...pin.poi_data,
          categories: [...pin.poi_data.categories],
          ...(pin.poi_data.tips ? { tips: [...pin.poi_data.tips] } : {}),
        }
      : null,
    created_at: pin.created_at,
    updated_at: pin.updated_at,
  }
}

export class MapExportService {
  mergePoiCache(
    pins: readonly PersistedPin[],
    fallbackCache: Readonly<Record<string, MapPoiEnrichment>> | undefined,
  ): Record<string, MapPoiEnrichment> {
    const next = clonePoiCache(fallbackCache)

    for (const pin of pins) {
      const enrichment = pin.poi_data
      if (!enrichment) continue

      const cacheKey = enrichment.fsq_id || pin.location.place_id || pin.id
      next[cacheKey] = {
        ...enrichment,
        categories: [...enrichment.categories],
        ...(enrichment.tips ? { tips: [...enrichment.tips] } : {}),
      }
    }

    return next
  }

  readTileRegionsForTrip(
    tripId: string,
    fallbackRegions: readonly MapTileRegion[] = [],
  ): readonly TileRegion[] {
    const stored =
      toStoredTileRegion(tripId, readStoredTileState()?.regions?.[tripId]) ??
      null

    const regions =
      stored !== null
        ? [stored]
        : fallbackRegions.map((region) => ({
            ...region,
            bbox: [...region.bbox] as [number, number, number, number],
          }))

    return this.mapBlockToTileRegions({
      pins: [],
      tile_regions: regions,
      poi_cache: {},
    })
  }

  normalizeMapBlock(
    source: TripMapBlock | null | undefined,
  ): TripMapBlock | undefined {
    if (!source) return undefined

    // Older versions saved the block of a file without a check.
    const { map: block } = readMap(source)
    const pins = block.pins.map(clonePin)
    const tileRegions = block.tile_regions.map(cloneTileRegion)
    const poiCache = clonePoiCache(block.poi_cache)

    if (
      pins.length === 0 &&
      tileRegions.length === 0 &&
      Object.keys(poiCache).length === 0
    ) {
      return undefined
    }

    return {
      pins,
      tile_regions: tileRegions,
      poi_cache: poiCache,
    }
  }

  buildMapBlock(payload: MapExportPayload): TripMapBlock | undefined {
    const pins = payload.pins.map(toMapPin)
    const tileRegions = payload.tileRegions.map(toMapTileRegion)
    const poiCache = clonePoiCache(payload.poiCache)

    if (
      pins.length === 0 &&
      tileRegions.length === 0 &&
      Object.keys(poiCache).length === 0
    ) {
      return undefined
    }

    return {
      pins,
      tile_regions: tileRegions,
      poi_cache: poiCache,
    }
  }

  mapBlockToPins(
    block: TripMapBlock | null | undefined,
    tripId: string,
  ): readonly PersistedPin[] {
    if (!block) return []
    return block.pins.map((pin) => toPersistedPin(pin, tripId))
  }

  mapBlockToTileRegions(
    block: TripMapBlock | null | undefined,
  ): readonly TileRegion[] {
    if (!block) return []
    return block.tile_regions.map((region) => ({
      id: region.id,
      trip_id: region.trip_id,
      name: region.name,
      bbox: [...region.bbox] as [number, number, number, number],
      zoom_min: region.zoom_min,
      zoom_max: region.zoom_max,
      pmtiles_url: region.pmtiles_url,
      bytes_estimate: region.bytes_estimate,
      status: region.status,
      downloaded_at: region.downloaded_at,
      expires_at: region.expires_at,
    }))
  }

  mapBlockToPoiCache(
    block: TripMapBlock | null | undefined,
  ): Record<string, MapPoiEnrichment> {
    return clonePoiCache(block?.poi_cache)
  }
}
