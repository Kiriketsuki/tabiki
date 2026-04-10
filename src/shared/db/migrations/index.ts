import type { Migration } from '../MigrationRunner'
import { initialSchema } from './001-initial-schema'
import { routesTableMigration } from './002-routes-table'
import { pinsTableMigration } from './003-pins-table'

export const migrations: readonly Migration[] = [
  initialSchema,
  routesTableMigration,
  pinsTableMigration,
]
