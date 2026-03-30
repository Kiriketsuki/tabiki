import type { Migration } from '../MigrationRunner'

export const initialSchema: Migration = {
  version: 1,
  name: 'initial_schema',

  async up(db) {
    await db.executeBatch([
      // -- Tables --
      {
        sql: `CREATE TABLE IF NOT EXISTS trips (
  id TEXT PRIMARY KEY,
  format_version TEXT NOT NULL,
  name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  home_currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'planning',
  body TEXT NOT NULL DEFAULT '',
  extra_fields TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`,
      },
      {
        sql: `CREATE TABLE IF NOT EXISTS destinations (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL,
  name TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  country TEXT,
  sort_order INTEGER NOT NULL,
  extra_fields TEXT,
  FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
)`,
      },
      {
        sql: `CREATE TABLE IF NOT EXISTS days (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL,
  format_version TEXT NOT NULL,
  date TEXT NOT NULL,
  day_number INTEGER NOT NULL,
  title TEXT,
  cities TEXT,
  body TEXT NOT NULL DEFAULT '',
  extra_fields TEXT,
  FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
)`,
      },
      {
        sql: `CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  day_id TEXT NOT NULL,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  time_start TEXT,
  time_end TEXT,
  duration INTEGER,
  category TEXT,
  booked INTEGER,
  sort_order INTEGER NOT NULL,
  location_name TEXT,
  location_address TEXT,
  location_lat REAL,
  location_lng REAL,
  location_place_id TEXT,
  cost_amount REAL,
  cost_currency TEXT,
  extra_fields TEXT,
  FOREIGN KEY (day_id) REFERENCES days(id) ON DELETE CASCADE
)`,
      },
      {
        sql: `CREATE TABLE IF NOT EXISTS trip_tags (
  trip_id TEXT NOT NULL,
  tag TEXT NOT NULL,
  PRIMARY KEY (trip_id, tag),
  FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
)`,
      },
      // -- Indexes --
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_destinations_trip_id ON destinations(trip_id)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_destinations_country ON destinations(country)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_days_trip_id_day_number ON days(trip_id, day_number)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_items_day_id ON items(day_id)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_items_cost_currency ON items(cost_currency)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_trip_tags_tag ON trip_tags(tag)`,
      },
    ])
  },

  async down(db) {
    await db.executeBatch([
      { sql: `DROP TABLE IF EXISTS trip_tags` },
      { sql: `DROP TABLE IF EXISTS items` },
      { sql: `DROP TABLE IF EXISTS days` },
      { sql: `DROP TABLE IF EXISTS destinations` },
      { sql: `DROP TABLE IF EXISTS trips` },
    ])
  },
}
