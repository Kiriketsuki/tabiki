/**
 * SqliteAdapter — thin wrapper around wa-sqlite with OPFS backend.
 *
 * Provides:
 *   - execute()       parameterized query → rows
 *   - executeBatch()  multiple statements in a single transaction
 *   - getDatabase()   raw db handle (migration runner only)
 *   - init()          initializes wa-sqlite with OPFS VFS
 *
 * Security note: ALL queries MUST be parameterized. String interpolation
 * into SQL is forbidden — pass values through the `params` argument only.
 */

import type { InjectionKey } from 'vue'

// ---- wa-sqlite dynamic imports ----------------------------------------
// These are loaded lazily so the adapter can be unit-tested without WASM.
// The OPFS VFS requires SharedArrayBuffer + cross-origin isolation headers.

export type SqliteAdapterRow = Record<string, unknown>

export interface ISqliteAdapter {
  init(): Promise<void>
  execute(sql: string, params?: unknown[]): Promise<SqliteAdapterRow[]>
  executeBatch(
    statements: Array<{ sql: string; params?: unknown[] }>,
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

  /**
   * Initialize the SQLite engine with the OPFS backend.
   *
   * Must be called once before any query methods. Calling again is a no-op.
   *
   * Throws `UnsupportedBrowserError` when OPFS is unavailable.
   */
  async init(): Promise<void> {
    if (this.#db !== null) {
      return
    }

    if (!('storage' in navigator) || !navigator.storage.getDirectory) {
      throw new UnsupportedBrowserError(
        'OPFS is not available in this browser.',
      )
    }

    // Dynamic imports keep the WASM bundle out of the main chunk and allow
    // unit tests to substitute a mock before init() is called.
    const [
      SQLite,
      { default: SQLiteESMFactory },
      { OriginPrivateFileSystemVFS },
    ] = await Promise.all([
      import('wa-sqlite'),
      import('wa-sqlite/dist/wa-sqlite-async.mjs'),
      import('wa-sqlite/src/examples/OriginPrivateFileSystemVFS.js'),
    ])

    const module = await SQLiteESMFactory()
    this.#sqlite3 = SQLite.Factory(module)

    const vfs = new OriginPrivateFileSystemVFS()
    await this.#sqlite3.vfs_register(vfs, true)

    this.#db = await this.#sqlite3.open_v2('trkip.db', undefined, 'opfs')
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

    const result = await this.#sqlite3.execWithParams(this.#db, sql, params)

    return this.#toRows(result.rows, result.columns)
  }

  /**
   * Execute multiple statements inside a single transaction.
   *
   * All statements succeed or all are rolled back. The transaction is
   * committed only after all statements step without error.
   */
  async executeBatch(
    statements: Array<{ sql: string; params?: unknown[] }>,
  ): Promise<void> {
    this.#assertReady()

    await this.#sqlite3.exec(this.#db, 'BEGIN')
    try {
      for (const { sql, params = [] } of statements) {
        await this.#sqlite3.execWithParams(this.#db, sql, params)
      }
      await this.#sqlite3.exec(this.#db, 'COMMIT')
    } catch (err) {
      await this.#sqlite3.exec(this.#db, 'ROLLBACK')
      throw err
    }
  }

  /**
   * Return the raw wa-sqlite database handle.
   *
   * Intended for migration `up()` implementations that need direct handle
   * access for operations not supported through `execute` / `executeBatch`.
   * Domain repositories must use `execute` / `executeBatch` and never
   * interact with the handle directly.
   */
  getDatabase(): number {
    this.#assertReady()
    return this.#db as number
  }

  // ---- private helpers -------------------------------------------------

  #assertReady(): void {
    if (this.#db === null || this.#sqlite3 === null) {
      throw new Error('SqliteAdapter.init() must be awaited before querying.')
    }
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
