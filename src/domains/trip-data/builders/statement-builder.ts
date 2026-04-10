import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import {
  tripToRow,
  destToRow,
  dayToRow,
  itemToRow,
} from '@/domains/trip-data/mappers/row-fns'
import { pinToRow } from '@/domains/map/mappers/pin-row-fns'

export interface SqlStatement {
  sql: string
  params: unknown[]
}

// ---------------------------------------------------------------------------
// Private helper
// ---------------------------------------------------------------------------

function buildInsert(
  table: string,
  row: Record<string, unknown>,
): SqlStatement {
  const columns = Object.keys(row)
  const placeholders = columns.map(() => '?').join(', ')
  return {
    sql: `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`,
    params: Object.values(row),
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function buildInsertStatements(
  entities: MappedEntities,
): SqlStatement[] {
  const statements: SqlStatement[] = []

  // 1. Trip
  statements.push(buildInsert('trips', tripToRow(entities.trip)))

  // 2. Destinations
  for (const dest of entities.destinations) {
    statements.push(buildInsert('destinations', destToRow(dest)))
  }

  // 3. Days
  for (const day of entities.days) {
    statements.push(buildInsert('days', dayToRow(day)))
  }

  // 4. Items
  for (const item of entities.items) {
    statements.push(buildInsert('items', itemToRow(item)))
  }

  // 5. Pins
  for (const pin of entities.pins) {
    statements.push(buildInsert('pins', pinToRow(pin)))
  }

  // 6. Tags
  for (const tag of entities.tags) {
    statements.push({
      sql: 'INSERT INTO trip_tags (trip_id, tag) VALUES (?, ?)',
      params: [entities.trip.id, tag],
    })
  }

  return statements
}

export function buildReplaceStatements(
  slug: string,
  entities: MappedEntities,
): SqlStatement[] {
  const deletes: SqlStatement[] = [
    { sql: 'DELETE FROM trip_tags WHERE trip_id = ?', params: [slug] },
    { sql: 'DELETE FROM pins WHERE trip_id = ?', params: [slug] },
    {
      sql: 'DELETE FROM items WHERE day_id IN (SELECT id FROM days WHERE trip_id = ?)',
      params: [slug],
    },
    { sql: 'DELETE FROM days WHERE trip_id = ?', params: [slug] },
    { sql: 'DELETE FROM destinations WHERE trip_id = ?', params: [slug] },
    { sql: 'DELETE FROM trips WHERE id = ?', params: [slug] },
  ]

  return [...deletes, ...buildInsertStatements(entities)]
}
