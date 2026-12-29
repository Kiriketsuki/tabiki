import type { Migration } from '../MigrationRunner'

/**
 * Enforce uniqueness of (trip_id, day_number) at the DB layer.
 *
 * The prior index `idx_days_trip_id_day_number` (from migration 001) is
 * non-unique, which left duplicate day_number rows possible under concurrent
 * inserts from multiple emit sites. Application-level locks (isAddingDay)
 * only cover a single call site.
 *
 * Existing installs may already contain duplicate `(trip_id, day_number)`
 * rows. Before creating the unique index, re-point child rows to the earliest
 * inserted day in each duplicate group, then delete the extra day rows.
 */
export const daysUniqueDayNumberMigration: Migration = {
  version: 6,
  name: 'days_unique_day_number',

  async up(db, options) {
    if (options?.empty) {
      await db.executeBatch([
        { sql: `DROP INDEX IF EXISTS idx_days_trip_id_day_number` },
        {
          sql: `CREATE UNIQUE INDEX IF NOT EXISTS idx_days_trip_id_day_number
                ON days(trip_id, day_number)`,
        },
      ])
      return
    }
    await db.executeBatch([
      {
        sql: `WITH duplicate_days AS (
                SELECT loser.id AS duplicate_id, winner.id AS canonical_id
                FROM days AS loser
                JOIN days AS winner
                  ON winner.trip_id = loser.trip_id
                 AND winner.day_number = loser.day_number
                 AND winner.rowid = (
                   SELECT MIN(rowid)
                   FROM days
                   WHERE trip_id = loser.trip_id
                     AND day_number = loser.day_number
                 )
                WHERE loser.rowid NOT IN (
                  SELECT MIN(rowid)
                  FROM days
                  GROUP BY trip_id, day_number
                )
              )
              UPDATE items
              SET day_id = (
                SELECT canonical_id
                FROM duplicate_days
                WHERE duplicate_id = items.day_id
              )
              WHERE day_id IN (
                SELECT duplicate_id
                FROM duplicate_days
              )`,
      },
      {
        sql: `WITH duplicate_days AS (
                SELECT loser.id AS duplicate_id, winner.id AS canonical_id
                FROM days AS loser
                JOIN days AS winner
                  ON winner.trip_id = loser.trip_id
                 AND winner.day_number = loser.day_number
                 AND winner.rowid = (
                   SELECT MIN(rowid)
                   FROM days
                   WHERE trip_id = loser.trip_id
                     AND day_number = loser.day_number
                 )
                WHERE loser.rowid NOT IN (
                  SELECT MIN(rowid)
                  FROM days
                  GROUP BY trip_id, day_number
                )
              )
              UPDATE pins
              SET day_id = (
                SELECT canonical_id
                FROM duplicate_days
                WHERE duplicate_id = pins.day_id
              )
              WHERE day_id IN (
                SELECT duplicate_id
                FROM duplicate_days
              )`,
      },
      {
        sql: `WITH duplicate_days AS (
                SELECT loser.id AS duplicate_id, winner.id AS canonical_id
                FROM days AS loser
                JOIN days AS winner
                  ON winner.trip_id = loser.trip_id
                 AND winner.day_number = loser.day_number
                 AND winner.rowid = (
                   SELECT MIN(rowid)
                   FROM days
                   WHERE trip_id = loser.trip_id
                     AND day_number = loser.day_number
                 )
                WHERE loser.rowid NOT IN (
                  SELECT MIN(rowid)
                  FROM days
                  GROUP BY trip_id, day_number
                )
              )
              UPDATE routes
              SET from_day_id = COALESCE(
                    (
                      SELECT canonical_id
                      FROM duplicate_days
                      WHERE duplicate_id = routes.from_day_id
                    ),
                    routes.from_day_id
                  ),
                  to_day_id = COALESCE(
                    (
                      SELECT canonical_id
                      FROM duplicate_days
                      WHERE duplicate_id = routes.to_day_id
                    ),
                    routes.to_day_id
                  )
              WHERE from_day_id IN (
                      SELECT duplicate_id
                      FROM duplicate_days
                    )
                 OR to_day_id IN (
                      SELECT duplicate_id
                      FROM duplicate_days
                    )`,
      },
      {
        sql: `DELETE FROM days
              WHERE rowid NOT IN (
                SELECT MIN(rowid)
                FROM days
                GROUP BY trip_id, day_number
              )`,
      },
      { sql: `DROP INDEX IF EXISTS idx_days_trip_id_day_number` },
      {
        sql: `CREATE UNIQUE INDEX IF NOT EXISTS idx_days_trip_id_day_number
              ON days(trip_id, day_number)`,
      },
    ])
  },

  async down(db) {
    await db.executeBatch([
      { sql: `DROP INDEX IF EXISTS idx_days_trip_id_day_number` },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_days_trip_id_day_number
              ON days(trip_id, day_number)`,
      },
    ])
  },
}
