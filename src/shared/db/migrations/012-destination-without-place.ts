import type { Migration } from '../MigrationRunner'
import { tripDateTriggers } from './011-trip-date'

type Column = 'lat' | 'lng'

/**
 * SQLite cannot remove NOT NULL from a column, so this makes the table again. The
 * new table gets its rows before its triggers, so no trip gets a new date.
 */
const rebuild = (type: string, value: (column: Column) => string) => [
  { sql: `DROP TABLE IF EXISTS new_destinations` },
  {
    sql: `CREATE TABLE new_destinations (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL,
  name TEXT NOT NULL,
  lat ${type},
  lng ${type},
  country TEXT,
  sort_order INTEGER NOT NULL,
  extra_fields TEXT,
  FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
)`,
  },
  {
    // A row without a trip would stop the whole migration.
    sql: `INSERT INTO new_destinations
  SELECT id, trip_id, name, ${value('lat')}, ${value('lng')}, country, sort_order,
    extra_fields
  FROM destinations WHERE trip_id IN (SELECT id FROM trips)`,
  },
  { sql: `DROP TABLE destinations` },
  { sql: `ALTER TABLE new_destinations RENAME TO destinations` },
  {
    sql: `CREATE INDEX IF NOT EXISTS idx_destinations_trip_id ON destinations(trip_id)`,
  },
  {
    sql: `CREATE INDEX IF NOT EXISTS idx_destinations_country ON destinations(country)`,
  },
  ...tripDateTriggers('destinations'),
]

const OCEAN_STOPS = `SELECT id FROM items WHERE location_lat = 0 AND location_lng = 0`

/** The app computed these routes to 0, 0. It computes a stale route again. */
const staleOceanRoutes = {
  sql: `UPDATE routes SET stale = 1
    WHERE from_item_id IN (${OCEAN_STOPS}) OR to_item_id IN (${OCEAN_STOPS})`,
}

/**
 * A destination can have no coordinates. Before, the app stored 0, 0 for such a
 * destination, and the map showed it in the ocean.
 */
export const destinationWithoutPlaceMigration: Migration = {
  version: 12,
  name: 'destination_without_place',

  async up(db) {
    await db.executeBatch([
      ...rebuild(
        'REAL',
        (column) =>
          `CASE WHEN lat = 0 AND lng = 0 THEN NULL ELSE ${column} END`,
      ),
      staleOceanRoutes,
    ])
  },

  async down(db) {
    await db.executeBatch(
      rebuild('REAL NOT NULL', (column) => `COALESCE(${column}, 0)`),
    )
  },
}
