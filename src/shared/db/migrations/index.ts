import type { Migration } from '../MigrationRunner'
import { initialSchema } from './001-initial-schema'
import { routesTableMigration } from './002-routes-table'
import { pinsTableMigration } from './003-pins-table'
import { bookingsTableMigration } from './004-bookings-tables'
import { budgetTablesMigration } from './005-budget-tables'

export const migrations: readonly Migration[] = [
  initialSchema,
  routesTableMigration,
  pinsTableMigration,
  bookingsTableMigration,
  budgetTablesMigration,
]
