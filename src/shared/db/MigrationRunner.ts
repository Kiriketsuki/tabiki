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
   * migrations may call `execute` for reads first.
   */
  up(db: ISqliteAdapter): Promise<void>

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
    const applied = await this.#getAppliedVersions()
    const pending = [...migrations]
      .sort((a, b) => a.version - b.version)
      .filter((m) => !applied.has(m.version))

    // WARNING: up() and #recordMigration() are NOT wrapped in a shared
    // transaction. If up() commits successfully but #recordMigration()
    // fails (e.g., disk full, process killed), the schema change is
    // permanent but unrecorded. On next boot the runner will re-apply
    // the migration. Therefore, up() implementations MUST be idempotent
    // (e.g., CREATE TABLE IF NOT EXISTS, INSERT OR IGNORE) to survive
    // re-application. A SAVEPOINT-based atomic wrapper is planned for
    // Epic 1 before the first real migration is added.
    for (const migration of pending) {
      await migration.up(this.db)
      await this.#recordMigration(migration)
    }
  }

  // ---- private helpers -------------------------------------------------

  async #ensureMigrationsTable(): Promise<void> {
    await this.db.execute(`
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
  async #getAppliedVersions(): Promise<Set<number>> {
    const readVersions = (db: SqliteReader) =>
      db.execute(`SELECT version FROM ${MIGRATIONS_TABLE}`)
    const read = async (db: SqliteReader) => {
      const tables = await db.execute(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`,
        [MIGRATIONS_TABLE],
      )
      return tables.length > 0 ? readVersions(db) : null
    }
    let rows = await (this.db.transaction?.(read) ?? read(this.db))
    if (rows === null) {
      await this.#ensureMigrationsTable()
      // Another window can start for the first time too, and be faster.
      rows = await readVersions(this.db)
    }
    return new Set(rows.map((row) => row['version'] as number))
  }

  async #recordMigration(migration: Migration): Promise<void> {
    // Two tabs can start at once and both run the same migration.
    await this.db.execute(
      `INSERT INTO ${MIGRATIONS_TABLE} (version, name, applied_at) VALUES (?, ?, ?)
       ON CONFLICT(version) DO NOTHING`,
      [migration.version, migration.name, new Date().toISOString()],
    )
  }
}
