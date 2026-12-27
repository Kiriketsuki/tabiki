import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow, SqliteReader } from '@/shared/db/SqliteAdapter'
import type { PersistedBookingBudgetOverride } from '@/domains/budget/models/persisted'
import { isBudgetCategory } from '@/domains/budget/models/budget-types'

export class BookingBudgetOverrideRepository extends BaseRepository<PersistedBookingBudgetOverride> {
  readonly tableName = 'booking_budget_overrides'

  toRow(entity: PersistedBookingBudgetOverride): Record<string, unknown> {
    return {
      booking_id: entity.booking_id,
      excluded: entity.excluded,
      override_category: entity.override_category,
      updated_at: entity.updated_at,
    }
  }

  fromRow(row: SqliteAdapterRow): PersistedBookingBudgetOverride {
    const rawCategory = row['override_category']
    return {
      booking_id: row['booking_id'] as string,
      excluded: (row['excluded'] as number) ?? 0,
      override_category: isBudgetCategory(rawCategory) ? rawCategory : null,
      updated_at: row['updated_at'] as string,
    }
  }

  /** Not applicable for this table — use findByBookingId() instead. */
  override findById(
    _id: string,
  ): Promise<PersistedBookingBudgetOverride | null> {
    throw new Error(
      'BookingBudgetOverrideRepository.findById() is not supported. Use findByBookingId(bookingId) instead.',
    )
  }

  /** Use upsert() to create booking budget overrides — PK is booking_id, not id. */
  override create(
    _entity: PersistedBookingBudgetOverride,
  ): Promise<PersistedBookingBudgetOverride> {
    throw new Error(
      'BookingBudgetOverrideRepository.create() is not supported. Use upsert() instead.',
    )
  }

  /** Use upsert() to update booking budget overrides — PK is booking_id, not id. */
  override update(
    _entity: PersistedBookingBudgetOverride,
  ): Promise<PersistedBookingBudgetOverride> {
    throw new Error(
      'BookingBudgetOverrideRepository.update() is not supported. Use upsert() instead.',
    )
  }

  async findByBookingId(
    bookingId: string,
  ): Promise<PersistedBookingBudgetOverride | null> {
    const rows = await this.db.execute(
      `SELECT * FROM ${this.tableName} WHERE booking_id = ? LIMIT 1`,
      [bookingId],
    )
    if (rows.length === 0) return null
    return this.fromRow(rows[0])
  }

  async findByTripId(
    tripId: string,
    reader: SqliteReader = this.db,
  ): Promise<PersistedBookingBudgetOverride[]> {
    const rows = await reader.execute(
      `SELECT * FROM ${this.tableName}
       WHERE booking_id IN (SELECT id FROM bookings WHERE trip_id = ?)
       ORDER BY booking_id`,
      [tripId],
    )
    return rows.map((row) => this.fromRow(row))
  }

  // A missing field keeps its value. An explicit null clears the category.
  async upsert(
    entity: Pick<PersistedBookingBudgetOverride, 'booking_id' | 'updated_at'> &
      Partial<
        Pick<PersistedBookingBudgetOverride, 'excluded' | 'override_category'>
      >,
  ): Promise<void> {
    const fields = (
      ['booking_id', 'excluded', 'override_category', 'updated_at'] as const
    ).filter((field) => entity[field] !== undefined)
    const changes = fields
      .filter((field) => field !== 'booking_id')
      .map((field) => `${field} = excluded.${field}`)
    await this.db.execute(
      `INSERT INTO ${this.tableName} (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})
       ON CONFLICT(booking_id) DO UPDATE SET ${changes.join(', ')}`,
      fields.map((field) => entity[field]),
    )
  }
}
