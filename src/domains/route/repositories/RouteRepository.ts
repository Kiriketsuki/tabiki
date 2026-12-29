import { withoutNoPlace } from '@/shared/point'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { locationStatement } from '@/domains/itinerary/repositories/ItemRepository'
import {
  buildInsert,
  buildUpdate,
} from '@/domains/trip-data/builders/statement-builder'
import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import { keepTripDate } from '@/shared/db/trip-date'
import type { PersistedRoute } from '@/domains/route/models/persisted'
import { routeToRow, routeFromRow } from '@/domains/route/mappers/row-fns'

export interface GuardedRouteUpsert {
  readonly route: PersistedRoute
  readonly from: { readonly lat: number | null; readonly lng: number | null }
  readonly to: { readonly lat: number | null; readonly lng: number | null }
}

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

  /**
   * Saves computed routes in one transaction. Skips a route whose trip or stop
   * vanished or moved in another window, and preserves a mode choice saved there.
   */
  async upsertMany(entities: readonly GuardedRouteUpsert[]): Promise<void> {
    if (entities.length === 0) return
    const now = new Date().toISOString()
    const statements = entities.map(({ route, from, to }) =>
      guardedUpsertStatement(
        this.toRow({
          ...route,
          created_at: route.created_at || now,
          updated_at: now,
        }),
        from,
        to,
      ),
    )
    await this.db.executeBatch(statements)
  }

  // The route service can find coordinates for either end of the line.
  // Save them only when the line (or its removal) can commit too.
  async saveComputed(
    id: string,
    route: PersistedRoute | null,
    stops: readonly PersistedItem[],
    updated: readonly PersistedItem[],
  ) {
    const existing = await this.findById(id)
    const write = existing ? buildUpdate : buildInsert
    const statements = updated.map((item) => {
      if (!item.location || !stops.some((stop) => stop.id === item.id))
        throw new Error('Check the stop location.')
      return locationStatement(item.id, item.location)
    })
    // The app found the coordinates by itself, so the trip keeps its date. A route
    // alone changes no date, and a read-only trip refuses each write to its row.
    const date = keepTripDate(
      `SELECT trip_id FROM days
       WHERE id = (SELECT day_id FROM items WHERE id = ?)`,
      [stops[0]?.id ?? null],
    )
    await this.db.executeBatch(
      [
        ...statements,
        route
          ? write(this.tableName, this.toRow(route))
          : { sql: 'DELETE FROM routes WHERE id = ?', params: [id] },
        ...(updated.length > 0 ? [date.statement] : []),
      ],
      async (reader) => {
        await date.read(reader)
        for (const stop of stops) {
          const [current] = await reader.execute(
            'SELECT * FROM items WHERE id = ?',
            [stop.id],
          )
          const location = stop.location && withoutNoPlace(stop.location)
          // The row can still hold 0, 0, and the stop has no coordinates then.
          const saved = withoutNoPlace({
            lat: current?.['location_lat'] as number | null,
            lng: current?.['location_lng'] as number | null,
          })
          if (
            !current ||
            current['day_id'] !== stop.day_id ||
            current['name'] !== stop.name ||
            current['location_name'] !== (location?.name ?? null) ||
            current['location_address'] !== (location?.address ?? null) ||
            (saved.lat ?? null) !== (location?.lat ?? null) ||
            (saved.lng ?? null) !== (location?.lng ?? null) ||
            current['location_place_id'] !== (location?.place_id ?? null)
          ) {
            throw new Error('The stop changed. Try the route again.')
          }
        }
        const [current] = await reader.execute(
          'SELECT * FROM routes WHERE id = ?',
          [id],
        )
        if (
          JSON.stringify(current ? this.fromRow(current) : null) !==
          JSON.stringify(existing)
        ) {
          throw new Error('The route changed. Try again.')
        }
      },
    )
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
    await this.db.execute(`DELETE FROM routes WHERE id IN (${placeholders})`, [
      ...ids,
    ])
  }

  async deleteByTripId(tripId: string): Promise<void> {
    await this.db.execute(`DELETE FROM routes WHERE trip_id = ?`, [tripId])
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

function guardedUpsertStatement(
  row: Record<string, unknown>,
  from: { readonly lat: number | null; readonly lng: number | null },
  to: { readonly lat: number | null; readonly lng: number | null },
): {
  sql: string
  params: unknown[]
} {
  const columns = Object.keys(row)
  const placeholders = columns.map(() => '?').join(', ')
  const updates = columns
    .filter((column) => column !== 'id' && column !== 'created_at')
    .map((column) => `${column} = excluded.${column}`)
    .join(', ')
  const values = columns.map((column) => row[column])

  return {
    sql: `INSERT INTO routes (${columns.join(', ')})
          SELECT ${placeholders}
          WHERE EXISTS (SELECT 1 FROM trips WHERE id = ?)
            AND EXISTS (
              SELECT 1 FROM items
              WHERE id = ?
                AND day_id = ?
                AND (CASE WHEN location_lat = 0 AND location_lng = 0 THEN NULL ELSE location_lat END) IS ?
                AND (CASE WHEN location_lat = 0 AND location_lng = 0 THEN NULL ELSE location_lng END) IS ?
            )
            AND EXISTS (
              SELECT 1 FROM items
              WHERE id = ?
                AND day_id = ?
                AND (CASE WHEN location_lat = 0 AND location_lng = 0 THEN NULL ELSE location_lat END) IS ?
                AND (CASE WHEN location_lat = 0 AND location_lng = 0 THEN NULL ELSE location_lng END) IS ?
            )
          ON CONFLICT(id) DO UPDATE SET ${updates}
          WHERE NOT (
            routes.mode_override = 1
            AND (excluded.mode_override = 0 OR excluded.mode != routes.mode)
          )`,
    params: [
      ...values,
      row['trip_id'],
      row['from_item_id'],
      row['from_day_id'],
      from.lat,
      from.lng,
      row['to_item_id'],
      row['to_day_id'],
      to.lat,
      to.lng,
    ],
  }
}
