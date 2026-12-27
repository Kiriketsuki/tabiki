import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'

/**
 * Hides the shared transaction of a database. Each migration then has transactions of
 * its own, as version 0.8.0 does it on a new phone.
 */
export const stepByStep = (db: ISqliteAdapter): ISqliteAdapter => ({
  init: () => db.init(),
  getDatabase: () => db.getDatabase(),
  execute: (sql, params) => db.execute(sql, params),
  executeBatch: (statements, check) => db.executeBatch(statements, check),
})
