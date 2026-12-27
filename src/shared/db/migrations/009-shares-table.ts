import type { Migration } from '../MigrationRunner'

/**
 * Holds one link for each trip that the planner shared.
 *
 * The table has no reference to `trips`. An import with replace deletes the trip row
 * first, and a cascade would then delete the link that the group already has.
 */
export const sharesTableMigration: Migration = {
  version: 9,
  name: 'shares_table',

  async up(db) {
    await db.executeBatch([
      {
        // The id is the id of the trip. The pending body is Base64, the queued files
        // and the checked lines are JSON.
        sql: `CREATE TABLE IF NOT EXISTS shares (
  id TEXT PRIMARY KEY,
  link_secret TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,
  booking_codes INTEGER NOT NULL DEFAULT 0,
  costs INTEGER NOT NULL DEFAULT 0,
  notes INTEGER NOT NULL DEFAULT 0,
  checked_lines TEXT NOT NULL DEFAULT '[]',
  published_digest TEXT,
  published_at TEXT,
  pending_version INTEGER,
  pending_body TEXT,
  pending_digest TEXT,
  pending_at TEXT,
  queued_files TEXT,
  queued_digest TEXT,
  queued_at TEXT,
  stop_state TEXT
)`,
      },
    ])
  },

  async down(db) {
    await db.executeBatch([{ sql: `DROP TABLE IF EXISTS shares` }])
  },
}
