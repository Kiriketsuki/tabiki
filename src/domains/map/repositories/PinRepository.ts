import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type { PersistedPin } from '@/domains/map/models/persisted'
import { pinFromRow, pinToRow } from '@/domains/map/mappers/pin-row-fns'

export class PinRepository extends BaseRepository<PersistedPin> {
  readonly tableName = 'pins'

  toRow(entity: PersistedPin): Record<string, unknown> {
    return pinToRow(entity)
  }

  fromRow(row: SqliteAdapterRow): PersistedPin {
    return pinFromRow(row)
  }

  async create(entity: PersistedPin): Promise<PersistedPin> {
    const now = new Date().toISOString()
    return super.create({
      ...entity,
      created_at: entity.created_at || now,
      updated_at: now,
    })
  }

  async update(entity: PersistedPin): Promise<PersistedPin> {
    return super.update({
      ...entity,
      updated_at: new Date().toISOString(),
    })
  }

  async upsert(entity: PersistedPin): Promise<PersistedPin> {
    const existing = await this.findById(entity.id)
    if (existing) {
      return this.update({
        ...entity,
        created_at: existing.created_at,
      })
    }

    return this.create(entity)
  }

  async findByTripId(tripId: string): Promise<PersistedPin[]> {
    const rows = await this.db.execute(
      `SELECT * FROM pins WHERE trip_id = ? ORDER BY COALESCE(sort_order, 2147483647), updated_at, id`,
      [tripId],
    )
    return rows.map((row) => this.fromRow(row))
  }

  async findByDayId(dayId: string): Promise<PersistedPin[]> {
    const rows = await this.db.execute(
      `SELECT * FROM pins WHERE day_id = ? ORDER BY COALESCE(sort_order, 2147483647), updated_at, id`,
      [dayId],
    )
    return rows.map((row) => this.fromRow(row))
  }

  async findUnassignedByTripId(tripId: string): Promise<PersistedPin[]> {
    const rows = await this.db.execute(
      `SELECT * FROM pins WHERE trip_id = ? AND day_id IS NULL ORDER BY COALESCE(sort_order, 2147483647), updated_at, id`,
      [tripId],
    )
    return rows.map((row) => this.fromRow(row))
  }

  async deleteByTripId(tripId: string): Promise<void> {
    await this.db.execute(`DELETE FROM pins WHERE trip_id = ?`, [tripId])
  }
}
