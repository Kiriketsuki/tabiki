import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type { PersistedExchangeRateCache } from '@/domains/budget/models/persisted'

export class ExchangeRateCacheRepository extends BaseRepository<PersistedExchangeRateCache> {
  readonly tableName = 'exchange_rate_cache'

  toRow(entity: PersistedExchangeRateCache): Record<string, unknown> {
    return {
      base_currency: entity.base_currency,
      target_currency: entity.target_currency,
      rate: entity.rate,
      fetched_at: entity.fetched_at,
    }
  }

  fromRow(row: SqliteAdapterRow): PersistedExchangeRateCache {
    return {
      base_currency: row['base_currency'] as string,
      target_currency: row['target_currency'] as string,
      rate: row['rate'] as number,
      fetched_at: row['fetched_at'] as string,
    }
  }

  /** Not applicable for this table — use findByPair() instead. */
  override findById(_id: string): Promise<PersistedExchangeRateCache | null> {
    throw new Error(
      'ExchangeRateCacheRepository.findById() is not supported. Use findByPair(base, target) instead.',
    )
  }

  /** Use upsert() to create exchange rate entries — composite PK prevents standard create(). */
  override create(
    _entity: PersistedExchangeRateCache,
  ): Promise<PersistedExchangeRateCache> {
    throw new Error(
      'ExchangeRateCacheRepository.create() is not supported. Use upsert() instead.',
    )
  }

  /** Use upsert() to update exchange rate entries — composite PK prevents standard update(). */
  override update(
    _entity: PersistedExchangeRateCache,
  ): Promise<PersistedExchangeRateCache> {
    throw new Error(
      'ExchangeRateCacheRepository.update() is not supported. Use upsert() instead.',
    )
  }

  async findByPair(
    base: string,
    target: string,
  ): Promise<PersistedExchangeRateCache | null> {
    const rows = await this.db.execute(
      `SELECT * FROM ${this.tableName} WHERE base_currency = ? AND target_currency = ? LIMIT 1`,
      [base, target],
    )
    if (rows.length === 0) return null
    return this.fromRow(rows[0])
  }

  async findAllForBase(base: string): Promise<PersistedExchangeRateCache[]> {
    const rows = await this.db.execute(
      `SELECT * FROM ${this.tableName} WHERE base_currency = ?`,
      [base],
    )
    return rows.map((row) => this.fromRow(row))
  }

  async upsert(entity: PersistedExchangeRateCache): Promise<void> {
    const { sql, params } = this.#upsertStatement(entity)
    await this.db.execute(sql, params)
  }

  /** Saves all rates or none of them. */
  async saveAll(
    entities: readonly PersistedExchangeRateCache[],
  ): Promise<void> {
    await this.db.executeBatch(
      entities.map((entity) => this.#upsertStatement(entity)),
    )
  }

  #upsertStatement(entity: PersistedExchangeRateCache): {
    sql: string
    params: unknown[]
  } {
    const row = this.toRow(entity)
    const columns = Object.keys(row)
    const placeholders = columns.map(() => '?').join(', ')
    return {
      sql: `INSERT OR REPLACE INTO ${this.tableName} (${columns.join(', ')}) VALUES (${placeholders})`,
      params: columns.map((column) => row[column]),
    }
  }
}
