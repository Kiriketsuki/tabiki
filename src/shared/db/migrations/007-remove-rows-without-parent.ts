import type { Migration } from '../MigrationRunner'
import type { ISqliteAdapter } from '../SqliteAdapter'

/** Each reference that the schema has, with the parents before their children. */
const REFERENCES: ReadonlyArray<
  readonly [table: string, column: string, parent: string]
> = [
  ['destinations', 'trip_id', 'trips'],
  ['trip_tags', 'trip_id', 'trips'],
  ['days', 'trip_id', 'trips'],
  ['items', 'day_id', 'days'],
  ['bookings', 'trip_id', 'trips'],
  ['booking_item_links', 'booking_id', 'bookings'],
  ['booking_item_links', 'item_id', 'items'],
  ['booking_attachments', 'booking_id', 'bookings'],
  ['booking_budget_overrides', 'booking_id', 'bookings'],
  ['budget_plans', 'trip_id', 'trips'],
  ['budget_categories', 'plan_id', 'budget_plans'],
  ['routes', 'trip_id', 'trips'],
  ['routes', 'from_item_id', 'items'],
  ['routes', 'to_item_id', 'items'],
  ['pins', 'trip_id', 'trips'],
]

const dayOf = (itemColumn: string): string =>
  `(SELECT items.day_id FROM items WHERE items.id = routes.${itemColumn})`

const PIN_WITHOUT_DAY = `pins.day_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM days WHERE days.id = pins.day_id)`

/** Copies the rows into _removed_rows, so that a mistake here can be undone. */
async function copyRows(
  db: ISqliteAdapter,
  table: string,
  condition: string,
): Promise<{ sql: string }> {
  const columns = await db.execute(`PRAGMA table_info(${table})`)
  const fields = columns.map(({ name }) => `'${String(name)}', ${String(name)}`)
  return {
    sql: `INSERT INTO _removed_rows (table_name, row, removed_at)
          SELECT '${table}', json_object(${fields.join(', ')}), datetime('now')
          FROM ${table} WHERE ${condition}`,
  }
}

/**
 * Remove the rows that older versions left behind.
 *
 * The app did not turn foreign keys on, so the delete of a stop or a booking
 * left its links, routes and files in the database. No screen can show those
 * rows. This migration applies the rules of the schema to them.
 *
 * A pin of a day that is gone stays. An import gave the day a new ID, and the
 * old ID still holds the date as "trip/date-suffix". The pin gets the day of
 * that date back. If there is no such day, the pin stays without one.
 *
 * A route also names the days of its stops. The stops know their day, so the
 * route gets the right days, and the app computes it again.
 *
 * All statements share one transaction, and a second run finds nothing.
 */
export const removeRowsWithoutParentMigration: Migration = {
  version: 7,
  name: 'remove_rows_without_parent',

  async up(db, options) {
    const createTable = {
      sql: `CREATE TABLE IF NOT EXISTS _removed_rows (
              id INTEGER PRIMARY KEY,
              table_name TEXT NOT NULL,
              row TEXT NOT NULL,
              removed_at TEXT NOT NULL
            )`,
    }
    if (options?.empty) {
      await db.execute(createTable.sql)
      return
    }
    const statements = [createTable]
    for (const [table, column, parent] of REFERENCES) {
      const condition = `NOT EXISTS (
        SELECT 1 FROM ${parent} WHERE ${parent}.id = ${table}.${column}
      )`
      statements.push(await copyRows(db, table, condition), {
        sql: `DELETE FROM ${table} WHERE ${condition}`,
      })
    }
    statements.push(await copyRows(db, 'pins', PIN_WITHOUT_DAY), {
      sql: `UPDATE pins SET day_id = (
              SELECT days.id FROM days
              WHERE days.trip_id = pins.trip_id
                AND pins.day_id LIKE '%/%'
                AND days.date = substr(pins.day_id, length(pins.trip_id) + 2, 10)
              LIMIT 1
            )
            WHERE ${PIN_WITHOUT_DAY}`,
    })
    statements.push({
      sql: `UPDATE routes
            SET from_day_id = ${dayOf('from_item_id')},
                to_day_id = ${dayOf('to_item_id')},
                stale = 1
            WHERE from_day_id != ${dayOf('from_item_id')}
               OR to_day_id != ${dayOf('to_item_id')}`,
    })

    // A cascade would delete the children before the copy sees them. The setting
    // cannot change inside a transaction. If the page dies here, the next start
    // opens a new connection, and that turns the rules on again.
    await db.execute('PRAGMA foreign_keys = OFF')
    try {
      await db.executeBatch(statements)
    } finally {
      await db.execute('PRAGMA foreign_keys = ON')
    }
  },

  // The table _removed_rows holds the only copy, so it stays.
  async down() {},
}
