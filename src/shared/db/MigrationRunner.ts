/**
 * MigrationRunner — schema version management for the SQLite database.
 *
 * Responsibilities:
 *   - Create the `_migrations` tracking table on first run
 *   - Apply any migrations whose version number has not yet been recorded
 *   - Record successful migrations with a UTC timestamp
 *   - Run migrations in ascending version order
 *   - Support rollback via `Migration.down()` (not invoked automatically;
 *     available for tooling or emergency recovery)
 *
 * Usage:
 *   const runner = new MigrationRunner(adapter)
 *   await runner.run(migrations)
 */

import type { ISqliteAdapter, SqliteReader } from './SqliteAdapter'

// ---- Migration interface -----------------------------------------------

export interface Migration {
  /** Unique monotonically increasing version number (e.g. 1, 2, 3 ...). */
  version: number

  /** Human-readable description of the migration (e.g. "create trips table"). */
  name: string

  /**
   * Apply this migration.
   *
   * Receives the adapter so migrations can execute arbitrary SQL in the
   * same connection. Schema-only migrations may use `executeBatch`; data
   * migrations may call `execute` for reads first. When `options.empty` is
   * true, the database has no rows yet so data-only repair statements can be
   * skipped while keeping the exact same schema.
   */
  up(db: ISqliteAdapter, options?: { readonly empty?: boolean }): Promise<void>

  /**
   * Revert this migration.
   *
   * Called only by explicit tooling or recovery flows — never invoked
   * automatically by `run()`.
   */
  down(db: ISqliteAdapter): Promise<void>
}

// ---- MigrationRunner --------------------------------------------------

const MIGRATIONS_TABLE = '_migrations'

/** Lets a migration use the open transaction, because SQLite cannot nest two. */
function insideTransaction(
  outside: ISqliteAdapter,
  reader: SqliteReader,
): ISqliteAdapter {
  return {
    init: () => Promise.resolve(),
    getDatabase: () => outside.getDatabase(),
    execute: (sql, params) => reader.execute(sql, params),
    transaction: (run) => run(reader),
    async executeBatch(statements, check) {
      await check?.(reader)
      for (const { sql, params } of statements)
        await reader.execute(sql, params)
    },
  }
}

export class MigrationRunner {
  constructor(private readonly db: ISqliteAdapter) {}

  /**
   * Apply all unapplied migrations from `migrations`, in ascending version order.
   *
   * SQLite DDL IS transactional when wrapped in an explicit transaction
   * (`BEGIN` / `COMMIT` / `ROLLBACK`). By default (implicit-transaction mode),
   * DDL statements auto-commit — but `executeBatch()` on the adapter wraps
   * its statements in an explicit transaction, providing rollback protection.
   *
   * Migration authors MUST use `this.db.executeBatch()` for multi-statement
   * `up()` implementations to ensure atomicity within that migration's own
   * statements. Single-statement migrations (e.g., one `CREATE TABLE`) are
   * safe without it. Note: this atomicity does NOT extend to the runner's
   * ledger-recording step — see the warning below in `run()`.
   *
   * If a migration's `up()` throws, the error propagates and subsequent
   * migrations are NOT attempted. The failed migration is not recorded.
   *
   * @param migrations - Full list of migrations the app knows about
   */
  async run(migrations: readonly Migration[]): Promise<void> {
    const inOrder = [...migrations].sort((a, b) => a.version - b.version)
    const applied = await this.#getAppliedVersions(inOrder)
    const pending = inOrder.filter((m) => !applied.has(m.version))

    // WARNING: up() and #recordMigration() are NOT wrapped in a shared
    // transaction. If up() commits successfully but #recordMigration()
    // fails (e.g., disk full, process killed), the schema change is
    // permanent but unrecorded. On next boot the runner will re-apply
    // the migration. Therefore, up() implementations MUST be idempotent
    // (e.g., CREATE TABLE IF NOT EXISTS, INSERT OR IGNORE) to survive
    // re-application. A SAVEPOINT-based atomic wrapper is planned for
    // Epic 1 before the first real migration is added.
    //
    // A new database has no such gap. #fillNewDatabase() needs one transaction.
    for (const migration of pending) {
      await migration.up(this.db)
      await this.#recordMigration(this.db, migration)
    }
  }

  // ---- private helpers -------------------------------------------------

  async #ensureMigrationsTable(db: SqliteReader): Promise<void> {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
        version   INTEGER PRIMARY KEY NOT NULL,
        name      TEXT    NOT NULL,
        applied_at TEXT   NOT NULL
      )
    `)
  }

  /**
   * Each start of the app asks this. One transaction needs only one lock, and a
   * CREATE statement would need one more, also when it changes nothing.
   */
  async #getAppliedVersions(
    migrations: readonly Migration[],
  ): Promise<Set<number>> {
    const readVersions = async (db: SqliteReader) => {
      const rows = await db.execute(`SELECT version FROM ${MIGRATIONS_TABLE}`)
      return new Set(rows.map((row) => row['version'] as number))
    }
    const read = async (db: SqliteReader) => {
      const tables = await db.execute(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`,
        [MIGRATIONS_TABLE],
      )
      return tables.length > 0 ? readVersions(db) : null
    }
    const applied = this.db.transaction
      ? await this.db.transaction(
          async (db) =>
            (await read(db)) ?? (await this.#fillNewDatabase(db, migrations)),
        )
      : await read(this.db)
    if (applied) return applied
    await this.#ensureMigrationsTable(this.db)
    // Another window can start for the first time too, and be faster.
    return readVersions(this.db)
  }

  /**
   * Runs all migrations of a new database in the transaction of the caller. WebKit
   * needs many milliseconds for each lock and each commit, and a new phone needed about
   * 30 of them. A page that dies here leaves an empty database.
   *
   * @returns The versions, or null if the database already has something.
   */
  async #fillNewDatabase(
    db: SqliteReader,
    migrations: readonly Migration[],
  ): Promise<Set<number> | null> {
    const anything = await db.execute(`SELECT 1 FROM sqlite_master LIMIT 1`)
    if (anything.length > 0) return null
    await this.#ensureMigrationsTable(db)
    const inside = insideTransaction(this.db, db)
    for (const migration of migrations) {
      await migration.up(inside, { empty: true })
      await this.#recordMigration(db, migration)
    }
    return new Set(migrations.map(({ version }) => version))
  }

  async #recordMigration(
    db: SqliteReader,
    migration: Migration,
  ): Promise<void> {
    // Two tabs can start at once and both run the same migration.
    await db.execute(
      `INSERT INTO ${MIGRATIONS_TABLE} (version, name, applied_at) VALUES (?, ?, ?)
       ON CONFLICT(version) DO NOTHING`,
      [migration.version, migration.name, new Date().toISOString()],
    )
  }
}
