import type { Migration } from '../MigrationRunner'

/** Deletes the rows whose parent does not exist. */
const deleteWithoutParent = (
  table: string,
  column: string,
  parent: string,
): { sql: string } => ({
  sql: `DELETE FROM ${table}
        WHERE NOT EXISTS (
          SELECT 1 FROM ${parent} WHERE ${parent}.id = ${table}.${column}
        )`,
})

/**
 * Remove the rows that older versions left behind.
 *
 * The app did not turn foreign keys on, so the delete of a stop or a booking
 * left its links, routes and files in the database. This migration applies the
 * rules of the schema to those rows: a rule with ON DELETE CASCADE deletes the
 * row, and a rule with ON DELETE SET NULL keeps it.
 *
 * Parents come before their children, so one pass is enough. All statements
 * share one transaction, and a second run finds nothing.
 */
export const removeRowsWithoutParentMigration: Migration = {
  version: 7,
  name: 'remove_rows_without_parent',

  async up(db) {
    await db.executeBatch([
      deleteWithoutParent('destinations', 'trip_id', 'trips'),
      deleteWithoutParent('trip_tags', 'trip_id', 'trips'),
      deleteWithoutParent('days', 'trip_id', 'trips'),
      deleteWithoutParent('items', 'day_id', 'days'),
      deleteWithoutParent('bookings', 'trip_id', 'trips'),
      deleteWithoutParent('booking_item_links', 'booking_id', 'bookings'),
      deleteWithoutParent('booking_item_links', 'item_id', 'items'),
      deleteWithoutParent('booking_attachments', 'booking_id', 'bookings'),
      deleteWithoutParent('booking_budget_overrides', 'booking_id', 'bookings'),
      deleteWithoutParent('budget_plans', 'trip_id', 'trips'),
      deleteWithoutParent('budget_categories', 'plan_id', 'budget_plans'),
      deleteWithoutParent('routes', 'trip_id', 'trips'),
      deleteWithoutParent('routes', 'from_item_id', 'items'),
      deleteWithoutParent('routes', 'to_item_id', 'items'),
      deleteWithoutParent('pins', 'trip_id', 'trips'),
      {
        sql: `UPDATE pins SET day_id = NULL
              WHERE day_id IS NOT NULL
                AND NOT EXISTS (SELECT 1 FROM days WHERE days.id = pins.day_id)`,
      },
    ])
  },

  // The removed rows cannot come back, and the schema did not change.
  async down() {},
}
