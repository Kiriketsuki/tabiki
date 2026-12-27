import type { Migration } from '../MigrationRunner'
import { initialSchema } from './001-initial-schema'
import { routesTableMigration } from './002-routes-table'
import { pinsTableMigration } from './003-pins-table'
import { bookingsTableMigration } from './004-bookings-tables'
import { budgetTablesMigration } from './005-budget-tables'
import { daysUniqueDayNumberMigration } from './006-days-unique-day-number'
import { removeRowsWithoutParentMigration } from './007-remove-rows-without-parent'
import { planSnapshotsMigration } from './008-plan-snapshots'
import { sharesTableMigration } from './009-shares-table'
import { tripDateMigration } from './011-trip-date'
import { destinationWithoutPlaceMigration } from './012-destination-without-place'

export const migrations: readonly Migration[] = [
  initialSchema,
  routesTableMigration,
  pinsTableMigration,
  bookingsTableMigration,
  budgetTablesMigration,
  daysUniqueDayNumberMigration,
  removeRowsWithoutParentMigration,
  planSnapshotsMigration,
  sharesTableMigration,
  tripDateMigration,
  destinationWithoutPlaceMigration,
]
