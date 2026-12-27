import type {
  MapPin,
  MapPoiEnrichment,
  MapTileRegion,
  TripMapBlock,
} from '@/lib/trkip-format/types/common'
import type { TrkipBudgetPlan } from '@/lib/trkip-format/types/budget'
import { isBudgetCategory } from '@/domains/budget/models/budget-types'

// The parser does not check the budget and the map of a trip file. One bad entry
// would stop the whole import, so these functions leave it out and count it.

const PIN_SOURCES: readonly unknown[] = ['user', 'poi', 'itinerary']

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const listOf = (block: unknown, key: string): readonly unknown[] => {
  const list = isRecord(block) ? block[key] : undefined
  return Array.isArray(list) ? list : []
}

function isPin(value: unknown): value is MapPin {
  if (!isRecord(value) || !isRecord(value['location'])) return false
  const { lat, lng } = value['location']
  return (
    typeof value['id'] === 'string' &&
    PIN_SOURCES.includes(value['source']) &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  )
}

function readPlace(value: unknown): MapPoiEnrichment | null {
  if (!isRecord(value) || !Array.isArray(value['categories'])) return null
  const { tips, ...place } = value
  // The app adds the tips later, so a place without readable tips is still good.
  return {
    ...place,
    ...(Array.isArray(tips) ? { tips } : {}),
  } as unknown as MapPoiEnrichment
}

const isTileRegion = (value: unknown): value is MapTileRegion =>
  isRecord(value) &&
  typeof value['id'] === 'string' &&
  Array.isArray(value['bbox']) &&
  value['bbox'].length === 4 &&
  value['bbox'].every((side) => Number.isFinite(side))

/**
 * Returns a complete map block and the number of entries that it left out. The
 * pins of the file are there too, because a complete pin hides what was absent.
 */
export function readMap(source: unknown): {
  map: TripMapBlock
  filePins: ReadonlyMap<string, Partial<MapPin>>
  skipped: number
} {
  const allPins = listOf(source, 'pins')
  // The last pin with an ID wins.
  const pinById = new Map(allPins.filter(isPin).map((pin) => [pin.id, pin]))
  const pins = [...pinById.values()].map((pin) => ({
    ...pin,
    day_id: typeof pin.day_id === 'string' ? pin.day_id : null,
    sort_order: pin.sort_order ?? null,
    poi_data: readPlace(pin.poi_data),
    created_at: pin.created_at ?? '',
    updated_at: pin.updated_at ?? '',
  }))

  const allRegions = listOf(source, 'tile_regions')
  const regions = allRegions.filter(isTileRegion)

  const cache = isRecord(source) ? source['poi_cache'] : undefined
  const allPlaces = Object.entries(isRecord(cache) ? cache : {})
  const places = allPlaces.flatMap(([key, value]) => {
    const place = readPlace(value)
    return place ? [[key, place] as const] : []
  })

  return {
    map: {
      pins,
      tile_regions: regions,
      poi_cache: Object.fromEntries(places),
    },
    filePins: pinById,
    skipped:
      allPins.length -
      pins.length +
      (allRegions.length - regions.length) +
      (allPlaces.length - places.length),
  }
}

/**
 * The part of the map that has no table: the map areas, and the places in the
 * cache that belong to no pin. A pin holds its own place, and the export builds
 * the cache of those places again.
 */
export function mapWithoutPins(map: TripMapBlock): TripMapBlock | undefined {
  const placesOfPins = new Set(
    map.pins.flatMap((pin) =>
      pin.poi_data
        ? [pin.poi_data.fsq_id || pin.location.place_id || pin.id]
        : [],
    ),
  )
  const places = Object.entries(map.poi_cache ?? {}).filter(
    ([key]) => !placesOfPins.has(key),
  )
  if (map.tile_regions.length === 0 && places.length === 0) return undefined
  return {
    pins: [],
    tile_regions: map.tile_regions,
    poi_cache: Object.fromEntries(places),
  }
}

/** An absent list is null. A list with anything but texts counts as absent. */
export function readTags(source: unknown): {
  tags: string[] | null
  skipped: number
} {
  if (source === undefined) return { tags: null, skipped: 0 }
  if (source === null) return { tags: [], skipped: 0 }
  const isReadable =
    Array.isArray(source) && source.every((tag) => typeof tag === 'string')
  return isReadable
    ? { tags: [...new Set(source)], skipped: 0 }
    : { tags: null, skipped: 1 }
}

export function readBudget(source: unknown): {
  budget: TrkipBudgetPlan | null
  skipped: number
} {
  if (source === undefined || source === null) {
    return { budget: null, skipped: 0 }
  }
  if (
    !isRecord(source) ||
    !Number.isFinite(source['total_amount']) ||
    typeof source['home_currency'] !== 'string'
  ) {
    return { budget: null, skipped: 1 }
  }
  const entries = listOf(source, 'categories')
  const categories = entries.filter(
    (entry): entry is TrkipBudgetPlan['categories'][number] =>
      isRecord(entry) &&
      isBudgetCategory(entry['category']) &&
      Number.isFinite(entry['allocated_amount']),
  )
  return {
    budget: {
      home_currency: source['home_currency'],
      total_amount: Number(source['total_amount']),
      categories,
    },
    skipped: entries.length - categories.length,
  }
}
