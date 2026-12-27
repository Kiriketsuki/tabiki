import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { itemFromRow } from '@/domains/trip/repositories/TripRepository'
import { itemToRow } from '@/domains/trip-data/mappers/row-fns'
import type { Location } from '@/lib/trkip-format/types/day'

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

  /**
   * Atomically move an item to a different day and reorder both source and
   * target day in a single transaction via `executeBatch`.
   *
   * @param item        The item with updated fields (including new day_id and sort_order)
   * @param sourceDayId The day the item is moving FROM
   * @param sourceDayItemIds  Ordered IDs for the source day (excluding the moved item)
   * @param targetDayItemIds  Ordered IDs for the target day (including the moved item)
   */
  async moveBetweenDays(
    item: PersistedItem,
    sourceDayId: string,
    sourceDayItemIds: string[],
    targetDayItemIds: string[],
  ): Promise<PersistedItem> {
    const statements: Array<{ sql: string; params: unknown[] }> = []

    // 1. Move the item to the new day and update all fields.
    // Safety: columns come from toRow() which returns hardcoded keys only (see BaseRepository
    // security contract). User data is bound via `?` params, never interpolated.
    const row = this.toRow(item)
    const columns = Object.keys(row).filter((col) => col !== 'id')
    const setClause = columns.map((col) => `${col} = ?`).join(', ')
    statements.push({
      sql: `UPDATE items SET ${setClause} WHERE id = ?`,
      params: [...columns.map((col) => row[col]), item.id],
    })

    // 2. Reorder source day (item already removed from this list)
    for (const [index, id] of sourceDayItemIds.entries()) {
      statements.push({
        sql: `UPDATE items SET sort_order = ? WHERE id = ? AND day_id = ?`,
        params: [index, id, sourceDayId],
      })
    }

    // 3. Reorder target day (item already inserted at correct position)
    for (const [index, id] of targetDayItemIds.entries()) {
      statements.push({
        sql: `UPDATE items SET sort_order = ? WHERE id = ? AND day_id = ?`,
        params: [index, id, item.day_id],
      })
    }

    await this.db.executeBatch(statements)

    const result = await this.findById(item.id)
    if (!result)
      throw new Error(`Item ${item.id} not found after moveBetweenDays`)
    return result
  }

  async updateLocation(
    itemId: string,
    location: Location,
  ): Promise<PersistedItem> {
    const { sql, params } = locationStatement(itemId, location)
    await this.db.execute(sql, params)

    const result = await this.findById(itemId)
    if (!result)
      throw new Error(`Item ${itemId} not found after location update`)
    return result
  }
}

export function locationStatement(itemId: string, location: Location) {
  return {
    sql: `UPDATE items SET location_name = ?, location_address = ?, location_lat = ?, location_lng = ?, location_place_id = ? WHERE id = ?`,
    params: [
      location.name,
      location.address ?? null,
      location.lat ?? null,
      location.lng ?? null,
      location.place_id ?? null,
      itemId,
    ],
  }
}
