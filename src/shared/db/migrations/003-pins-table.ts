import type { Migration } from '../MigrationRunner'

export const pinsTableMigration: Migration = {
  version: 3,
  name: 'pins_table',

  async up(db) {
    await db.executeBatch([
      {
        sql: `CREATE TABLE IF NOT EXISTS pins (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('user','poi','itinerary')),
  day_id TEXT,
  sort_order INTEGER,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  name TEXT,
  address TEXT,
  place_id TEXT,
  poi_data TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
  FOREIGN KEY (day_id) REFERENCES days(id) ON DELETE SET NULL
)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_pins_trip_id ON pins(trip_id)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_pins_day_id ON pins(day_id)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_pins_trip_source ON pins(trip_id, source)`,
      },
    ])
  },

  async down(db) {
    await db.executeBatch([{ sql: `DROP TABLE IF EXISTS pins` }])
  },
}
