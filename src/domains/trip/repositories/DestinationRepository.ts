import { fromStoredPoint } from '@/shared/point'
import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type { PersistedDestination } from '@/domains/trip/models/persisted'
import { deserializeExtraFields } from '@/shared/db/extraFields'
import { generateNanoid } from '@/lib/trkip-format/ids/generate-id'
import { destToRow } from '@/domains/trip-data/mappers/row-fns'

export class DestinationRepository extends BaseRepository<PersistedDestination> {
  readonly tableName = 'destinations'

  toRow(entity: PersistedDestination): Record<string, unknown> {
    return destToRow(entity)
  }

  fromRow(row: SqliteAdapterRow): PersistedDestination {
    const extra = deserializeExtraFields(row['extra_fields'] as string | null)
    return {
      ...(extra ?? {}),
      id: row['id'] as string,
      trip_id: row['trip_id'] as string,
      name: row['name'] as string,
      ...fromStoredPoint({
        lat: row['lat'] as number,
        lng: row['lng'] as number,
      }),
      country: (row['country'] as string) ?? undefined,
      sort_order: row['sort_order'] as number,
    }
  }

  async findByTripId(tripId: string): Promise<PersistedDestination[]> {
    const rows = await this.db.execute(
      `SELECT * FROM destinations WHERE trip_id = ? ORDER BY sort_order`,
      [tripId],
    )
    return rows.map((r) => this.fromRow(r))
  }

  async replaceForTrip(
    tripId: string,
    destinations: ReadonlyArray<Omit<PersistedDestination, 'id'>>,
  ): Promise<PersistedDestination[]> {
    const statements: Array<{ sql: string; params?: unknown[] }> = [
      { sql: `DELETE FROM destinations WHERE trip_id = ?`, params: [tripId] },
    ]

    for (const dest of destinations) {
      const id = generateNanoid()
      const entity = { ...dest, id } as PersistedDestination
      const row = this.toRow(entity)
      statements.push({
        sql: `INSERT INTO destinations (id, trip_id, name, lat, lng, country, sort_order, extra_fields) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          row.id,
          row.trip_id,
          row.name,
          row.lat,
          row.lng,
          row.country,
          row.sort_order,
          row.extra_fields,
        ],
      })
    }

    await this.db.executeBatch(statements)
    return this.findByTripId(tripId)
  }
}
