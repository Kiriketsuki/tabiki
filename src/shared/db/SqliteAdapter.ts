/**
 * SqliteAdapter — thin wrapper around wa-sqlite with IndexedDB backend.
 *
 * Provides:
 *   - execute()       parameterized query → rows
 *   - transaction()   queries under one lock → result
 *   - executeBatch()  multiple statements in a single transaction
 *   - getDatabase()   raw db handle (migration runner only)
 *   - init()          initializes wa-sqlite with IDBAtomicVFS
 *
 * Security note: ALL queries MUST be parameterized. String interpolation
 * into SQL is forbidden — pass values through the `params` argument only.
 */

import type { InjectionKey } from 'vue'
import { logger } from '@/shared/logger'
import { restartAfterDelete, TRIP_DATABASE } from './delete-databases'

// ---- wa-sqlite dynamic imports ----------------------------------------
// These are loaded lazily so the adapter can be unit-tested without WASM.
// IDBAtomicVFS uses IndexedDB. It works on the main thread without workers.

export type SqliteAdapterRow = Record<string, unknown>

export type SqliteReader = Pick<ISqliteAdapter, 'execute'>

export interface ISqliteAdapter {
  init(): Promise<void>
  execute(sql: string, params?: unknown[]): Promise<SqliteAdapterRow[]>
  /** A reader inside a transaction cannot start another one. */
  transaction?<T>(run: (db: SqliteReader) => Promise<T>): Promise<T>
  /**
   * The check runs inside the transaction, before the first statement. If it
   * throws, nothing changes. No other tab can write between the check and the end.
   */
  executeBatch(
    statements: Array<{ sql: string; params?: unknown[] }>,
    check?: (db: SqliteReader) => Promise<void>,
  ): Promise<void>
  getDatabase(): number
}

// Vue injection key — allows provide/inject in the component tree
export const SQLITE_ADAPTER_KEY: InjectionKey<ISqliteAdapter> =
  Symbol('SqliteAdapter')

// ---- SqliteAdapter implementation -------------------------------------

export class SqliteAdapter implements ISqliteAdapter {
  #db: number | null = null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  #sqlite3: any = null
  #queue: Promise<unknown> = Promise.resolve()

  /**
   * Initialize the SQLite engine with the IndexedDB backend.
   *
   * Must be called once before any query methods. Calling again is a no-op.
   *
   * Throws if the browser does not support IndexedDB or WebAssembly.
   */
  async init(): Promise<void> {
    if (this.#db !== null) {
      return
    }

    // Dynamic imports keep the WASM bundle out of the main chunk and allow
    // unit tests to substitute a mock before init() is called.
    const [SQLite, { default: SQLiteESMFactory }, { IDBAtomicVFS }] =
      await Promise.all([
        import('wa-sqlite'),
        import('wa-sqlite/dist/wa-sqlite-async.mjs'),
        import('@/shared/db/vfs/IDBAtomicVFS.js'),
      ])

    const module = await SQLiteESMFactory()
    this.#sqlite3 = SQLite.Factory(module)

    const vfs = new IDBAtomicVFS(TRIP_DATABASE, restartAfterDelete)
    await this.#sqlite3.vfs_register(vfs, true)

    const db = await this.#sqlite3.open_v2('trkip.db')
    // SQLite ignores all REFERENCES and ON DELETE rules without this. It is a
    // setting of the connection, not of the file, so each start sets it again.
    await this.#sqlite3.exec(db, 'PRAGMA foreign_keys = ON')
    this.#db = db
  }

  /**
   * Execute a single parameterized SQL query and return all result rows.
   *
   * @param sql     - SQL string with `?` placeholders
   * @param params  - Values bound to placeholders in order
   * @returns       - Array of row objects keyed by column name
   */
  async execute(
    sql: string,
    params: unknown[] = [],
  ): Promise<SqliteAdapterRow[]> {
    this.#assertReady()

    return this.#enqueue(() => this.#run(sql, params))
  }

  /**
   * Execute multiple statements inside a single transaction.
   *
   * All statements succeed or all are rolled back. The transaction is
   * committed only after all statements step without error.
   */
  async executeBatch(
    statements: Array<{ sql: string; params?: unknown[] }>,
    check?: (db: SqliteReader) => Promise<void>,
  ): Promise<void> {
    return this.transaction(async (db) => {
      await check?.(db)
      for (const { sql, params = [] } of statements) {
        await this.#sqlite3.execWithParams(this.#db, sql, params)
      }
    })
  }

  /** Use the supplied reader for all queries so they hold one SQLite lock. */
  async transaction<T>(run: (db: SqliteReader) => Promise<T>): Promise<T> {
    this.#assertReady()

    return this.#enqueue(async () => {
      await this.#sqlite3.exec(this.#db, 'BEGIN')
      try {
        // This read must not wait in the queue, because the queue waits for it.
        const result = await run({
          execute: (sql, params) => this.#run(sql, params),
        })
        await this.#sqlite3.exec(this.#db, 'COMMIT')
        return result
      } catch (err) {
        await this.#rollBack()
        throw err
      }
    })
  }

  /**
   * Return the raw wa-sqlite database handle.
   *
   * Intended for migration `up()` implementations that need direct handle
   * access for operations that the adapter does not support.
   * Domain repositories must use `execute` / `executeBatch` and never
   * interact with the handle directly.
   */
  getDatabase(): number {
    this.#assertReady()
    return this.#db as number
  }

  // ---- private helpers -------------------------------------------------

  /**
   * Serialize all DB operations through a single queue. wa-sqlite's
   * Asyncify stack does not support concurrent async operations — two
   * overlapping execWithParams calls corrupt the WASM memory.
   */
  #enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const task = this.#queue.then(fn, () => fn())
    this.#queue = task.catch(() => {})
    return task
  }

  /** Never throws, so that the caller can report the error of the save itself. */
  async #rollBack(): Promise<void> {
    try {
      await this.#sqlite3.exec(this.#db, 'ROLLBACK')
    } catch (error) {
      // SQLite rolls back by itself when the device is full. ROLLBACK then fails.
      logger.error('[storage] The rollback did not run.', error)
    }
  }

  #assertReady(): void {
    if (this.#db === null || this.#sqlite3 === null) {
      throw new Error('SqliteAdapter.init() must be awaited before querying.')
    }
  }

  async #run(sql: string, params: unknown[] = []): Promise<SqliteAdapterRow[]> {
    const result = await this.#sqlite3.execWithParams(this.#db, sql, params)
    return this.#toRows(result.rows, result.columns)
  }

  #toRows(rows: unknown[][], columns: string[]): SqliteAdapterRow[] {
    return rows.map((row) => {
      const obj: SqliteAdapterRow = {}
      columns.forEach((col, i) => {
        obj[col] = row[i]
      })
      return obj
    })
  }
}

// ---- Error types -------------------------------------------------------

export class UnsupportedBrowserError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UnsupportedBrowserError'
  }
}
