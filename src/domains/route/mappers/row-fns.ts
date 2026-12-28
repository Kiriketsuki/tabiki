import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type { PersistedRoute } from '@/domains/route/models/persisted'

function isPosition(value: unknown): value is readonly [number, number] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number'
  )
}

function parseGeometry(value: string | null): PersistedRoute['geometry'] {
  if (!value) return null

  try {
    const parsed = JSON.parse(value) as PersistedRoute['geometry']
    if (parsed?.type !== 'LineString' || !Array.isArray(parsed.coordinates)) {
      return null
    }
    const [first, last] = parsed.ends ?? []
    return {
      type: 'LineString',
      coordinates: parsed.coordinates
        .filter(isPosition)
        .map((coordinate) => [coordinate[0], coordinate[1]] as const),
      ...(isPosition(first) && isPosition(last) ? { ends: [first, last] } : {}),
    }
  } catch (error) {
    console.debug('[RouteMapper] failed to parse geometry JSON: %o', error)
    return null
  }
}

export function routeToRow(entity: PersistedRoute): Record<string, unknown> {
  return {
    id: entity.id,
    trip_id: entity.trip_id,
    from_item_id: entity.from_item_id,
    to_item_id: entity.to_item_id,
    from_day_id: entity.from_day_id,
    to_day_id: entity.to_day_id,
    mode: entity.mode,
    mode_override: entity.mode_override ? 1 : 0,
    distance_m: entity.distance_m,
    duration_s: entity.duration_s,
    geometry: entity.geometry ? JSON.stringify(entity.geometry) : null,
    source: entity.source,
    cross_day: entity.cross_day ? 1 : 0,
    stale: entity.stale ? 1 : 0,
    created_at: entity.created_at,
    updated_at: entity.updated_at,
  }
}

export function routeFromRow(row: SqliteAdapterRow): PersistedRoute {
  return {
    id: row['id'] as string,
    trip_id: row['trip_id'] as string,
    from_item_id: row['from_item_id'] as string,
    to_item_id: row['to_item_id'] as string,
    from_day_id: row['from_day_id'] as string,
    to_day_id: row['to_day_id'] as string,
    mode: row['mode'] as PersistedRoute['mode'],
    mode_override: (row['mode_override'] as number) === 1,
    distance_m: row['distance_m'] as number,
    duration_s: row['duration_s'] as number,
    geometry: parseGeometry((row['geometry'] as string | null) ?? null),
    source: row['source'] as PersistedRoute['source'],
    cross_day: (row['cross_day'] as number) === 1,
    stale: (row['stale'] as number) === 1,
    created_at: row['created_at'] as string,
    updated_at: row['updated_at'] as string,
  }
}
