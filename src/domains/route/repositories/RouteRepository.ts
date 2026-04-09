import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type { PersistedRoute } from '@/domains/route/models/persisted'
import { routeToRow, routeFromRow } from '@/domains/route/mappers/row-fns'

export class RouteRepository extends BaseRepository<PersistedRoute> {
  readonly tableName = 'routes'

  toRow(entity: PersistedRoute): Record<string, unknown> {
    return routeToRow(entity)
  }

  fromRow(row: SqliteAdapterRow): PersistedRoute {
    return routeFromRow(row)
  }

  async create(entity: PersistedRoute): Promise<PersistedRoute> {
    const now = new Date().toISOString()
    return super.create({
      ...entity,
      created_at: entity.created_at || now,
      updated_at: now,
    })
  }

  async update(entity: PersistedRoute): Promise<PersistedRoute> {
    const now = new Date().toISOString()
    return super.update({
      ...entity,
      updated_at: now,
    })
  }

  async upsert(entity: PersistedRoute): Promise<PersistedRoute> {
    const existing = await this.findById(entity.id)
    if (existing) {
      return this.update({
        ...entity,
        created_at: existing.created_at,
      })
    }

    return this.create(entity)
  }

  async findByTripId(tripId: string): Promise<PersistedRoute[]> {
    const rows = await this.db.execute(
      `SELECT * FROM routes WHERE trip_id = ? ORDER BY updated_at, id`,
      [tripId],
    )
    return rows.map((row) => this.fromRow(row))
  }

  async findByItemPair(
    tripId: string,
    fromItemId: string,
    toItemId: string,
  ): Promise<PersistedRoute | null> {
    const rows = await this.db.execute(
      `SELECT * FROM routes WHERE trip_id = ? AND from_item_id = ? AND to_item_id = ?`,
      [tripId, fromItemId, toItemId],
    )
    if (rows.length === 0) {
      return null
    }
    return this.fromRow(rows[0])
  }

  async deleteMany(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return

    const placeholders = ids.map(() => '?').join(', ')
    await this.db.execute(
      `DELETE FROM routes WHERE id IN (${placeholders})`,
      [...ids],
    )
  }

  async deleteByTripId(tripId: string): Promise<void> {
    await this.db.execute(
      `DELETE FROM routes WHERE trip_id = ?`,
      [tripId],
    )
  }

  async markStale(ids: readonly string[], stale: boolean): Promise<void> {
    if (ids.length === 0) return

    const placeholders = ids.map(() => '?').join(', ')
    await this.db.execute(
      `UPDATE routes SET stale = ?, updated_at = ? WHERE id IN (${placeholders})`,
      [stale ? 1 : 0, new Date().toISOString(), ...ids],
    )
  }

  async markStaleByItemId(itemId: string, stale: boolean): Promise<void> {
    await this.db.execute(
      `UPDATE routes SET stale = ?, updated_at = ? WHERE from_item_id = ? OR to_item_id = ?`,
      [stale ? 1 : 0, new Date().toISOString(), itemId, itemId],
    )
  }
}
