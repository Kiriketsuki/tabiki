import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type { TripDatabase } from '@/shared/db/PhoneSqliteAdapter'

/** Stands in for the native part of the phone app, with the same three commands. */
export function fakeTripDatabase(path: string): TripDatabase {
  let connection: DatabaseSync | undefined
  const close = () => {
    connection?.close()
    connection = undefined
  }
  return {
    open() {
      close()
      connection = new DatabaseSync(path, {
        enableForeignKeyConstraints: false,
      })
      return Promise.resolve()
    },
    run({ sql, values }) {
      return new Promise((resolve) => {
        if (!connection) throw new Error('The database is not open.')
        const statement = connection.prepare(sql)
        statement.setReturnArrays(true)
        const rows = statement.all(...(values as SQLInputValue[]))
        resolve({
          columns: statement.columns().map(({ name }) => name),
          rows: rows as unknown as Array<Array<string | number | null>>,
        })
      })
    },
    delete() {
      close()
      return Promise.resolve()
    },
  }
}
