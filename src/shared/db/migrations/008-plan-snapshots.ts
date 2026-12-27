import type { Migration } from '../MigrationRunner'

/**
 * Holds the stops before a quick change and before a test day, so that the
 * planner can go back. A trip has at most one row of each kind. The rows never
 * go into an export or a backup.
 */
export const planSnapshotsMigration: Migration = {
  version: 8,
  name: 'plan_snapshots',

  async up(db) {
    await db.execute(`CREATE TABLE IF NOT EXISTS plan_snapshots (
      trip_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('undo', 'test')),
      label TEXT NOT NULL,
      trip_date TEXT NOT NULL,
      stops_before TEXT NOT NULL,
      stops_after TEXT NOT NULL,
      PRIMARY KEY (trip_id, kind),
      FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
    )`)
  },

  async down(db) {
    await db.execute('DROP TABLE IF EXISTS plan_snapshots')
  },
}
