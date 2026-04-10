import type { Migration } from '../MigrationRunner'

export const bookingsTableMigration: Migration = {
  version: 4,
  name: 'bookings_table',

  async up(db) {
    await db.executeBatch([
      {
        sql: `CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('flight','hotel','activity','restaurant','generic')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','cancelled')),
  name TEXT NOT NULL,
  confirmation_code TEXT,
  provider TEXT,
  date_start TEXT,
  date_end TEXT,
  cost_amount REAL,
  cost_currency TEXT,
  notes TEXT,
  extra_fields TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_bookings_trip_id ON bookings(trip_id)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_bookings_trip_type ON bookings(trip_id, type)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_bookings_trip_status ON bookings(trip_id, status)`,
      },
      {
        sql: `CREATE TABLE IF NOT EXISTS booking_item_links (
  booking_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  PRIMARY KEY (booking_id, item_id),
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
  FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_bil_item_id ON booking_item_links(item_id)`,
      },
      {
        sql: `CREATE TABLE IF NOT EXISTS booking_attachments (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('document','photo')),
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_path TEXT NOT NULL,
  thumbnail_path TEXT,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_ba_booking_id ON booking_attachments(booking_id)`,
      },
    ])
  },

  async down(db) {
    await db.executeBatch([
      { sql: `DROP TABLE IF EXISTS booking_attachments` },
      { sql: `DROP TABLE IF EXISTS booking_item_links` },
      { sql: `DROP TABLE IF EXISTS bookings` },
    ])
  },
}
