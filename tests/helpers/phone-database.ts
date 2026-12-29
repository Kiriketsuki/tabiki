import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type { TripDatabase } from '@/shared/db/PhoneSqliteAdapter'

/** Node gives SQLite each number as a fraction, and the phone does not. */
const toSqlite = (value: string | number | null): SQLInputValue =>
  Number.isInteger(value) ? BigInt(value as number) : value

/** Stands in for the native part of the phone app. */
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
        // The phone runs only the first statement of a text and says nothing.
        if (statement.sourceSQL.trim() !== sql.trim())
          throw new Error(`Send each statement alone: ${sql}`)
        statement.setReturnArrays(true)
        const rows = statement.all(...values.map(toSqlite))
        resolve({
          columns: statement.columns().map(({ name }) => name),
          rows: rows as unknown as Array<Array<string | number | null>>,
        })
      })
    },
    checked() {
      return Promise.resolve()
    },
    delete() {
      close()
      return Promise.resolve()
    },
  }
}
