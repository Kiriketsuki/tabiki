import type { Migration } from '../MigrationRunner'

const STOPS_WITHOUT_PLACE = `SELECT id FROM items WHERE location_lat = 0 AND location_lng = 0`

/**
 * Older versions took 0, 0 for a real place and computed routes to it, across the
 * ocean. The app computes a stale route again, and it now knows that 0, 0 is no place.
 */
export const routesToNoPlaceMigration: Migration = {
  version: 12,
  name: 'routes_to_no_place',

  async up(db, options) {
    if (options?.empty) return
    await db.execute(
      `UPDATE routes SET stale = 1
       WHERE from_item_id IN (${STOPS_WITHOUT_PLACE})
          OR to_item_id IN (${STOPS_WITHOUT_PLACE})`,
    )
  },

  // A stale route is always correct, so nothing has to go back.
  async down() {},
}
