import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { itemFromRow } from '@/domains/trip/repositories/TripRepository'
import { itemToRow } from '@/domains/trip-data/mappers/row-fns'

export class ItemRepository extends BaseRepository<PersistedItem> {
  readonly tableName = 'items'

  toRow(entity: PersistedItem): Record<string, unknown> {
    return itemToRow(entity)
  }

  fromRow(row: SqliteAdapterRow): PersistedItem {
    return itemFromRow(row)
  }

  async findByDayId(dayId: string): Promise<PersistedItem[]> {
    const rows = await this.db.execute(
      `SELECT * FROM items WHERE day_id = ? ORDER BY sort_order`,
      [dayId],
    )
    return rows.map((r) => this.fromRow(r))
  }

  async reorder(dayId: string, itemIds: string[]): Promise<void> {
    const statements = itemIds.map((id, index) => ({
      sql: `UPDATE items SET sort_order = ? WHERE id = ? AND day_id = ?`,
      params: [index, id, dayId],
    }))
    await this.db.executeBatch(statements)
  }

  async moveToDay(itemId: string, newDayId: string): Promise<PersistedItem> {
    await this.db.execute(`UPDATE items SET day_id = ? WHERE id = ?`, [
      newDayId,
      itemId,
    ])
    const result = await this.findById(itemId)
    if (!result) throw new Error(`Item ${itemId} not found after move`)
    return result
  }
}
