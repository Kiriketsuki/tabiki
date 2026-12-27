import type { Migration } from '../MigrationRunner'

/** Finds the trip of a row. "row" stands for the old or the new row. */
type TripOf = (row: 'NEW' | 'OLD') => string

const direct: TripOf = (row) => `${row}.trip_id`
const byBooking: TripOf = (row) =>
  `(SELECT trip_id FROM bookings WHERE id = ${row}.booking_id)`

/**
 * Each table with something that a person can edit. The date says which copy of a
 * trip is newer, so only an edit of the person may change it. A write that the app
 * makes by itself uses keepTripDate from trip-date.ts.
 *
 * Two tables of a trip are not here on purpose. The app computes the routes by
 * itself. When a screen lets the person choose the travel mode of a route, that
 * write must set the date too. A row of plan_snapshots always comes with a change
 * of the stops.
 */
const TABLES: Readonly<Record<string, TripOf>> = {
  destinations: direct,
  trip_tags: direct,
  days: direct,
  items: (row) => `(SELECT trip_id FROM days WHERE id = ${row}.day_id)`,
  pins: direct,
  bookings: direct,
  booking_item_links: byBooking,
  booking_attachments: byBooking,
  booking_budget_overrides: byBooking,
  budget_plans: direct,
  budget_categories: (row) =>
    `(SELECT trip_id FROM budget_plans WHERE id = ${row}.plan_id)`,
}

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`

const EVENTS = [
  ['insert', 'NEW'],
  ['update', 'NEW'],
  ['delete', 'OLD'],
] as const

const triggerName = (table: string, event: string): string =>
  `trip_date_${table}_${event}`

/** A migration that makes a table again needs its triggers again. */
export const tripDateTriggers = (table: keyof typeof TABLES) =>
  EVENTS.map(([event, row]) => ({
    sql: `CREATE TRIGGER IF NOT EXISTS ${triggerName(table, event)}
          AFTER ${event} ON ${table}
          BEGIN
            UPDATE trips SET updated_at = ${NOW} WHERE id = ${TABLES[table](row)};
          END`,
  }))

/**
 * Sets the date of a trip after each edit. A trigger does it, so no screen and no
 * new code can forget it.
 */
export const tripDateMigration: Migration = {
  version: 11,
  name: 'trip_date',

  async up(db) {
    await db.executeBatch(Object.keys(TABLES).flatMap(tripDateTriggers))
  },

  async down(db) {
    await db.executeBatch(
      Object.keys(TABLES).flatMap((table) =>
        EVENTS.map(([event]) => ({
          sql: `DROP TRIGGER IF EXISTS ${triggerName(table, event)}`,
        })),
      ),
    )
  },
}
