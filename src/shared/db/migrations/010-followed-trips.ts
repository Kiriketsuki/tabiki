import type { Migration } from '../MigrationRunner'

/** How each table finds its trip. `{row}` becomes NEW or OLD. */
const TRIP_OF: Readonly<Record<string, string>> = {
  trips: '{row}.id',
  destinations: '{row}.trip_id',
  days: '{row}.trip_id',
  trip_tags: '{row}.trip_id',
  bookings: '{row}.trip_id',
  pins: '{row}.trip_id',
  budget_plans: '{row}.trip_id',
  plan_snapshots: '{row}.trip_id',
  items: '(SELECT trip_id FROM days WHERE id = {row}.day_id)',
  booking_item_links:
    '(SELECT trip_id FROM bookings WHERE id = {row}.booking_id)',
  booking_attachments:
    '(SELECT trip_id FROM bookings WHERE id = {row}.booking_id)',
  booking_budget_overrides:
    '(SELECT trip_id FROM bookings WHERE id = {row}.booking_id)',
  budget_categories:
    '(SELECT trip_id FROM budget_plans WHERE id = {row}.plan_id)',
}

const ROWS: Readonly<Record<string, readonly string[]>> = {
  INSERT: ['NEW'],
  UPDATE: ['OLD', 'NEW'],
  DELETE: ['OLD'],
}

const triggers = Object.entries(TRIP_OF).flatMap(([table, trip]) =>
  Object.entries(ROWS).map(([action, rows]) => {
    const trips = rows.map((row) => trip.replace('{row}', row)).join(', ')
    return {
      name: `lock_${table}_${action.toLowerCase()}`,
      sql: `CREATE TRIGGER IF NOT EXISTS lock_${table}_${action.toLowerCase()}
BEFORE ${action} ON ${table}
WHEN EXISTS (SELECT 1 FROM followed_trips WHERE is_open = 0 AND id IN (${trips}))
BEGIN
  SELECT RAISE(ABORT, 'This trip is read-only');
END`,
    }
  }),
)

/**
 * Holds the trips that this phone follows through a link, and locks them.
 *
 * More than 60 places in the app write to a trip. The lock is in the database, so
 * that no old or new place can change a followed trip. Only an update of the link
 * sets `is_open`, and it closes the trip again in the same transaction.
 *
 * The table `routes` has no lock. The app works the routes out by itself.
 */
export const followedTripsMigration: Migration = {
  version: 10,
  name: 'followed_trips',

  async up(db) {
    await db.executeBatch([
      {
        // The id is the id of the trip on this phone.
        sql: `CREATE TABLE IF NOT EXISTS followed_trips (
  id TEXT PRIMARY KEY,
  link_secret TEXT NOT NULL,
  version INTEGER NOT NULL,
  published_at TEXT,
  checked_at TEXT NOT NULL,
  is_open INTEGER NOT NULL DEFAULT 0
)`,
      },
      ...triggers.map(({ sql }) => ({ sql })),
    ])
  },

  async down(db) {
    await db.executeBatch([
      ...triggers.map(({ name }) => ({
        sql: `DROP TRIGGER IF EXISTS ${name}`,
      })),
      { sql: `DROP TABLE IF EXISTS followed_trips` },
    ])
  },
}
