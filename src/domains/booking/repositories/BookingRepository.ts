import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import {
  bookingFromRow,
  bookingToRow,
} from '@/domains/booking/mappers/row-fns'

export class BookingRepository extends BaseRepository<PersistedBooking> {
  readonly tableName = 'bookings'

  toRow(entity: PersistedBooking): Record<string, unknown> {
    return bookingToRow(entity)
  }

  fromRow(row: SqliteAdapterRow): PersistedBooking {
    return bookingFromRow(row)
  }

  async create(entity: PersistedBooking): Promise<PersistedBooking> {
    const now = new Date().toISOString()
    return super.create({
      ...entity,
      created_at: entity.created_at || now,
      updated_at: entity.updated_at || now,
    })
  }

  async update(entity: PersistedBooking): Promise<PersistedBooking> {
    const now = new Date().toISOString()
    return super.update({
      ...entity,
      updated_at: now,
    })
  }

  async findByTripId(tripId: string): Promise<PersistedBooking[]> {
    const rows = await this.db.execute(
      `SELECT * FROM bookings WHERE trip_id = ? ORDER BY COALESCE(date_start, '9999-12-31T23:59:59.999Z'), updated_at, id`,
      [tripId],
    )
    return rows.map((row) => this.fromRow(row))
  }
}
