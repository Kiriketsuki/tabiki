import type { Migration } from '../MigrationRunner'
import { initialSchema } from './001-initial-schema'
import { routesTableMigration } from './002-routes-table'

export const migrations: readonly Migration[] = [
  initialSchema,
  routesTableMigration,
]
