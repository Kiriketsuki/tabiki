import type { Migration } from '../MigrationRunner'

export const routesTableMigration: Migration = {
  version: 2,
  name: 'routes_table',

  async up(db) {
    await db.executeBatch([
      {
        sql: `CREATE TABLE IF NOT EXISTS routes (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL,
  from_item_id TEXT NOT NULL,
  to_item_id TEXT NOT NULL,
  from_day_id TEXT NOT NULL,
  to_day_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  mode_override INTEGER NOT NULL DEFAULT 0,
  distance_m REAL NOT NULL,
  duration_s REAL NOT NULL,
  geometry TEXT,
  source TEXT NOT NULL,
  cross_day INTEGER NOT NULL DEFAULT 0,
  stale INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
  FOREIGN KEY (from_item_id) REFERENCES items(id) ON DELETE CASCADE,
  FOREIGN KEY (to_item_id) REFERENCES items(id) ON DELETE CASCADE
)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_routes_trip_id ON routes(trip_id)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_routes_from_item ON routes(from_item_id)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_routes_to_item ON routes(to_item_id)`,
      },
      {
        sql: `CREATE UNIQUE INDEX IF NOT EXISTS idx_routes_pair ON routes(trip_id, from_item_id, to_item_id)`,
      },
    ])
  },

  async down(db) {
    await db.executeBatch([{ sql: `DROP TABLE IF EXISTS routes` }])
  },
}
