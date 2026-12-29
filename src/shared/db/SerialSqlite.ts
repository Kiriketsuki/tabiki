import { logger } from '@/shared/logger'
import { recordFault, recordTime } from '@/shared/report-log'
import type { SqliteAdapterRow, SqliteReader } from './SqliteAdapter'

export interface Statement {
  readonly sql: string
  readonly params?: unknown[]
}

// Observe only the outcome and duration. No SQL or values go into the report.
function timeSave<T>(task: Promise<T>, didWrite = () => true): Promise<T> {
  const start = performance.now()
  const finish = (failed: boolean) => {
    if (!didWrite()) return
    recordTime('save', performance.now() - start)
    if (failed) recordFault('fault:save')
  }
  void task.then(
    () => finish(false),
    () => finish(true),
  )
  return task
}

/**
 * The rules of each save, for the browser and for the phone. A class below it knows
 * only how one statement runs.
 */
export abstract class SerialSqlite {
  #queue: Promise<unknown> = Promise.resolve()

  /** Throws when `init` did not open the database. */
  protected abstract assertReady(): void

  /** Runs one statement at once. Only the queue of this class may call it. */
  protected abstract run(
    sql: string,
    params?: unknown[],
  ): Promise<SqliteAdapterRow[]>

  /** Runs BEGIN, COMMIT or ROLLBACK, which have no values and no rows. */
  protected async command(sql: string): Promise<void> {
    await this.run(sql)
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
    this.assertReady()
    const task = this.#enqueue(() => this.run(sql, params))
    return /^\s*(INSERT|REPLACE|UPDATE|DELETE)\b/i.test(sql)
      ? timeSave(task)
      : task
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
    // A check can stop a save because another window already made the change.
    let checked = !check
    const task = this.transaction(async (db) => {
      await check?.(db)
      checked = true
      // The check can fill the parameters of a statement, so read them only now.
      for (const { sql, params = [] } of statements) await this.run(sql, params)
    })
    return timeSave(task, () => checked)
  }

  /** Use the supplied reader for all queries so they hold one SQLite lock. */
  async transaction<T>(run: (db: SqliteReader) => Promise<T>): Promise<T> {
    this.assertReady()

    return this.#enqueue(async () => {
      await this.command('BEGIN')
      try {
        // This read must not wait in the queue, because the queue waits for it.
        const result = await run({
          execute: (sql, params) => this.run(sql, params),
        })
        await this.command('COMMIT')
        return result
      } catch (error) {
        await this.#rollBack()
        throw error
      }
    })
  }

  /** Two statements at the same moment damage the memory of wa-sqlite. */
  #enqueue<T>(work: () => Promise<T>): Promise<T> {
    const task = this.#queue.then(work, () => work())
    this.#queue = task.catch(() => {})
    return task
  }

  /** Never throws, so that the caller can report the error of the save itself. */
  async #rollBack(): Promise<void> {
    try {
      await this.command('ROLLBACK')
    } catch (error) {
      // SQLite rolls back by itself when the device is full. ROLLBACK then fails.
      logger.error('[storage] The rollback did not run.', error)
    }
  }
}
