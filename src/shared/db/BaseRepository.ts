/**
 * BaseRepository — abstract base class for all domain repositories.
 *
 * Provides standard CRUD operations backed by SqliteAdapter. Subclasses
 * define the table name and the bidirectional mapping between domain
 * entities and raw database rows.
 *
 * Design constraints:
 *   - NEVER mutates input objects — always returns new instances
 *   - All SQL is parameterized — no string interpolation of user data
 *   - SECURITY CONTRACT: `tableName` and all keys returned by `toRow()` MUST be
 *     hardcoded string literals defined by the developer. They are interpolated into
 *     SQL as identifiers. User data is ONLY bound via `?` placeholders. Subclass
 *     authors MUST NEVER derive column names from user input, external payloads, or
 *     Object.keys() of deserialized data (e.g. .trkip imports).
 *     Audited: 2026-04-10 — all toRow() impls verified safe (see issue #94).
 *   - Business logic must NOT be placed here; keep it in domain services
 */

import type { ISqliteAdapter, SqliteAdapterRow } from './SqliteAdapter'

export abstract class BaseRepository<T> {
  /** Name of the database table backing this repository. */
  abstract readonly tableName: string

  /**
   * @remarks `db.getDatabase()` is reserved for {@link MigrationRunner} only.
   * Use execute() for queries, transaction() for related reads and executeBatch() for saves.
   * Direct handle access bypasses parameterized-query safety — never call it here.
   */
  constructor(protected readonly db: ISqliteAdapter) {}

  /**
   * Convert a domain entity to a plain row object suitable for INSERT/UPDATE.
   *
   * Must return a NEW object — never a reference to the entity or its fields.
   */
  abstract toRow(entity: T): Record<string, unknown>

  /**
   * Convert a raw database row into a domain entity.
   *
   * Must return a NEW object — never the row reference.
   */
  abstract fromRow(row: SqliteAdapterRow): T

  // ---- CRUD -------------------------------------------------------------

  /**
   * Return all rows from the table as domain entities.
   */
  async findAll(): Promise<T[]> {
    const rows = await this.db.execute(`SELECT * FROM ${this.tableName}`)
    return rows.map((row) => this.fromRow(row))
  }

  /**
   * Return a single entity by primary key, or `null` if not found.
   */
  async findById(id: string): Promise<T | null> {
    const rows = await this.db.execute(
      `SELECT * FROM ${this.tableName} WHERE id = ?`,
      [id],
    )
    if (rows.length === 0) {
      return null
    }
    return this.fromRow(rows[0])
  }

  /**
   * Insert a new entity. Returns the entity as stored (a new object).
   */
  async create(entity: T): Promise<T> {
    const row = this.toRow(entity)
    const columns = Object.keys(row)
    const placeholders = columns.map(() => '?').join(', ')
    const values = columns.map((col) => row[col])

    await this.db.execute(
      `INSERT INTO ${this.tableName} (${columns.join(', ')}) VALUES (${placeholders})`,
      values,
    )

    // Re-read to ensure the returned object reflects the persisted state
    const id = row['id'] as string
    const saved = await this.findById(id)
    if (saved === null) {
      throw new Error(
        `${this.tableName}: entity not found after create (id=${id})`,
      )
    }
    return saved
  }

  /**
   * Update an existing entity. Returns the updated entity (a new object).
   *
   * Assumes the entity has an `id` field in its row representation.
   */
  async update(entity: T): Promise<T> {
    const row = this.toRow(entity)
    const id = row['id'] as string
    const columns = Object.keys(row).filter((col) => col !== 'id')
    const setClause = columns.map((col) => `${col} = ?`).join(', ')
    const values: unknown[] = [...columns.map((col) => row[col]), id]

    await this.db.execute(
      `UPDATE ${this.tableName} SET ${setClause} WHERE id = ?`,
      values,
    )

    const updated = await this.findById(id)
    if (updated === null) {
      throw new Error(
        `${this.tableName}: entity not found after update (id=${id})`,
      )
    }
    return updated
  }

  /**
   * Delete an entity by primary key.
   */
  async delete(id: string): Promise<void> {
    await this.db.execute(`DELETE FROM ${this.tableName} WHERE id = ?`, [id])
  }
}
