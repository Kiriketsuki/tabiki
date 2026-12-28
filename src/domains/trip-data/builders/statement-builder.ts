import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import {
  tripToRow,
  destToRow,
  dayToRow,
  itemToRow,
} from '@/domains/trip-data/mappers/row-fns'
import { pinToRow } from '@/domains/map/mappers/pin-row-fns'
import { bookingBudgetOverrideToRow } from '@/domains/budget/mappers/booking-budget'
import {
  bookingToRow,
  bookingItemLinkToRow,
  bookingAttachmentToRow,
} from '@/domains/booking/mappers/row-fns'
import {
  budgetPlanToRow,
  budgetCategoryToRow,
} from '@/domains/budget/mappers/budget-mapper'

export interface SqlStatement {
  sql: string
  params: unknown[]
}

function columnNames(row: Record<string, unknown>): string[] {
  const names = Object.keys(row)
  if (names.some((name) => !/^[a-z_]+$/.test(name)))
    throw new Error('Invalid column name.')
  return names
}

export function buildInsert(
  table: string,
  row: Record<string, unknown>,
  verb: 'INSERT' | 'INSERT OR IGNORE' | 'INSERT OR REPLACE' = 'INSERT',
): SqlStatement {
  const columns = columnNames(row)
  const placeholders = columns.map(() => '?').join(', ')
  return {
    sql: `${verb} INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`,
    params: Object.values(row),
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

// Only pass rows from a mapper. The column names are part of the SQL.
export function buildUpdate(
  table: string,
  row: Record<string, unknown>,
): SqlStatement {
  const columns = columnNames(row).filter((key) => key !== 'id')
  return {
    sql: `UPDATE ${table} SET ${columns.map((key) => key + ' = ?').join(', ')} WHERE id = ?`,
    params: [...columns.map((key) => row[key]), row['id']],
  }
}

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

  // 7. Bookings
  for (const booking of entities.bookings) {
    statements.push(buildInsert('bookings', bookingToRow(booking)))
  }

  // 8. Booking links
  for (const link of entities.booking_links) {
    statements.push(
      buildInsert('booking_item_links', bookingItemLinkToRow(link)),
    )
  }

  // 9. Booking attachments
  for (const attachment of entities.booking_attachments) {
    statements.push(
      buildInsert('booking_attachments', bookingAttachmentToRow(attachment)),
    )
  }

  // 9b. How a booking counts in the budget
  for (const override of entities.booking_budget_overrides ?? []) {
    statements.push(
      buildInsert(
        'booking_budget_overrides',
        bookingBudgetOverrideToRow(override),
      ),
    )
  }

  // 10. Budget plan
  if (entities.budget_plan) {
    statements.push(
      buildInsert('budget_plans', budgetPlanToRow(entities.budget_plan)),
    )
  }

  // 11. Budget categories
  for (const cat of entities.budget_categories ?? []) {
    statements.push(buildInsert('budget_categories', budgetCategoryToRow(cat)))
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
      sql: 'DELETE FROM booking_attachments WHERE booking_id IN (SELECT id FROM bookings WHERE trip_id = ?)',
      params: [slug],
    },
    {
      sql: 'DELETE FROM booking_item_links WHERE booking_id IN (SELECT id FROM bookings WHERE trip_id = ?)',
      params: [slug],
    },
    { sql: 'DELETE FROM bookings WHERE trip_id = ?', params: [slug] },
    {
      sql: 'DELETE FROM items WHERE day_id IN (SELECT id FROM days WHERE trip_id = ?)',
      params: [slug],
    },
    { sql: 'DELETE FROM days WHERE trip_id = ?', params: [slug] },
    { sql: 'DELETE FROM destinations WHERE trip_id = ?', params: [slug] },
    { sql: 'DELETE FROM budget_plans WHERE trip_id = ?', params: [slug] },
    { sql: 'DELETE FROM trips WHERE id = ?', params: [slug] },
  ]

  return [...deletes, ...buildInsertStatements(entities)]
}
