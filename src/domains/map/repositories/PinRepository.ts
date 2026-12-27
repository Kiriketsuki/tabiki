import {
  buildInsert,
  buildUpdate,
} from '@/domains/trip-data/builders/statement-builder'
import { destToRow, itemToRow } from '@/domains/trip-data/mappers/row-fns'
import { generateNanoid } from '@/lib/trkip-format/ids/generate-id'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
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

  async drop(pin: PersistedPin, first: boolean) {
    const now = new Date().toISOString()
    const statements = [
      buildInsert(
        this.tableName,
        this.toRow({ ...pin, created_at: now, updated_at: now }),
      ),
    ]
    if (first) {
      statements.push(
        buildInsert(
          'destinations',
          destToRow({
            id: generateNanoid(),
            trip_id: pin.trip_id,
            name: 'Destination 1',
            lat: pin.location.lat,
            lng: pin.location.lng,
            sort_order: 0,
          }),
        ),
      )
    }
    await this.db.executeBatch(statements, async (reader) => {
      const [destination] = await reader.execute(
        'SELECT id FROM destinations WHERE trip_id = ? LIMIT 1',
        [pin.trip_id],
      )
      if (first === Boolean(destination))
        throw new Error('The destinations changed. Open the trip again.')
    })
  }

  async addToDay(pin: PersistedPin, item: PersistedItem) {
    const existing = await this.findById(pin.id)
    const now = new Date().toISOString()
    const saved = {
      ...pin,
      created_at: existing?.created_at || pin.created_at || now,
      updated_at: now,
    }
    const write = existing ? buildUpdate : buildInsert
    await this.db.executeBatch(
      [
        buildInsert('items', itemToRow(item)),
        write(this.tableName, this.toRow(saved)),
      ],
      async (reader) => {
        const [day] = await reader.execute(
          'SELECT trip_id FROM days WHERE id = ?',
          [item.day_id],
        )
        const [current] = await reader.execute(
          'SELECT * FROM pins WHERE id = ?',
          [pin.id],
        )
        if (
          day?.['trip_id'] !== pin.trip_id ||
          pin.day_id !== item.day_id ||
          (existing &&
            (existing.trip_id !== pin.trip_id ||
              existing.source === 'itinerary')) ||
          JSON.stringify(current ? this.fromRow(current) : null) !==
            JSON.stringify(existing)
        ) {
          throw new Error('The place or day changed. Open the trip again.')
        }
      },
    )
    return saved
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
