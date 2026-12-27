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
        // The id is the id of the trip. Each act of the planner takes the next ticket.
        // The columns from `switches` on hold JSON, because the app always reads and
        // writes each one as a whole.
        sql: `CREATE TABLE IF NOT EXISTS shares (
  id TEXT PRIMARY KEY,
  link_secret TEXT NOT NULL,
  ticket INTEGER NOT NULL,
  version INTEGER NOT NULL,
  server_mark TEXT,
  stop_state TEXT,
  switches TEXT NOT NULL,
  checked_lines TEXT NOT NULL,
  sent TEXT NOT NULL,
  planner TEXT,
  queued TEXT,
  pending TEXT
)`,
      },
      // Each delete of a trip is an act, also one that knows nothing of the shares. It
      // takes the next ticket, so nothing that waited goes out after a new import.
      {
        sql: `CREATE TRIGGER IF NOT EXISTS shares_after_trip_delete
  AFTER DELETE ON trips
BEGIN
  UPDATE shares SET ticket = ticket + 1, queued = NULL, pending = NULL
    WHERE id = OLD.id;
END`,
      },
    ])
  },

  async down(db) {
    await db.executeBatch([
      { sql: `DROP TRIGGER IF EXISTS shares_after_trip_delete` },
      { sql: `DROP TABLE IF EXISTS shares` },
    ])
  },
}
