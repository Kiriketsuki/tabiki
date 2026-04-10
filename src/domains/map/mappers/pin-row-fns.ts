import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type {
  PersistedPin,
  PoiEnrichment,
} from '@/domains/map/models/persisted'

function serializePoiData(data: PoiEnrichment | null): string | null {
  if (data === null) return null
  return JSON.stringify(data)
}

function isValidPoiEnrichment(value: unknown): value is PoiEnrichment {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate['fsq_id'] === 'string' &&
    typeof candidate['name'] === 'string' &&
    Array.isArray(candidate['categories']) &&
    typeof candidate['fetched_at'] === 'string'
  )
}

function deserializePoiData(raw: unknown): PoiEnrichment | null {
  if (typeof raw !== 'string' || raw.length === 0) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isValidPoiEnrichment(parsed)) return null
    return parsed
  } catch {
    return null
  }
}

export function pinToRow(entity: PersistedPin): Record<string, unknown> {
  return {
    id: entity.id,
    trip_id: entity.trip_id,
    source: entity.source,
    day_id: entity.day_id,
    sort_order: entity.sort_order,
    lat: entity.location.lat,
    lng: entity.location.lng,
    name: entity.location.name ?? null,
    address: entity.location.address ?? null,
    place_id: entity.location.place_id ?? null,
    poi_data: serializePoiData(entity.poi_data),
    created_at: entity.created_at,
    updated_at: entity.updated_at,
  }
}

function validatePinRow(row: SqliteAdapterRow): void {
  const requiredStrings: ReadonlyArray<string> = [
    'id',
    'trip_id',
    'source',
    'created_at',
    'updated_at',
  ]
  for (const field of requiredStrings) {
    if (typeof row[field] !== 'string') {
      throw new Error(
        `Invalid pin row: missing or malformed '${field}' field (expected string, got ${typeof row[field]})`,
      )
    }
  }

  const requiredNumbers: ReadonlyArray<string> = ['lat', 'lng']
  for (const field of requiredNumbers) {
    if (typeof row[field] !== 'number') {
      throw new Error(
        `Invalid pin row: missing or malformed '${field}' field (expected number, got ${typeof row[field]})`,
      )
    }
  }
}

export function pinFromRow(row: SqliteAdapterRow): PersistedPin {
  validatePinRow(row)

  const name = typeof row['name'] === 'string' ? row['name'] : null
  const address = typeof row['address'] === 'string' ? row['address'] : null
  const placeId =
    typeof row['place_id'] === 'string' ? row['place_id'] : null

  return {
    id: row['id'] as string,
    trip_id: row['trip_id'] as string,
    source: row['source'] as PersistedPin['source'],
    day_id: (row['day_id'] as string | null) ?? null,
    sort_order: (row['sort_order'] as number | null) ?? null,
    location: {
      lat: row['lat'] as number,
      lng: row['lng'] as number,
      ...(name ? { name } : {}),
      ...(address ? { address } : {}),
      ...(placeId ? { place_id: placeId } : {}),
    },
    poi_data: deserializePoiData(row['poi_data']),
    created_at: row['created_at'] as string,
    updated_at: row['updated_at'] as string,
  }
}
