import { PlainError } from '@/domains/trip-data/services/plain-error'
import {
  buildInsert,
  buildUpdate,
} from '@/domains/trip-data/builders/statement-builder'
import { linkStatements } from './BookingItemLinkRepository'
import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import { bookingFromRow, bookingToRow } from '@/domains/booking/mappers/row-fns'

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

  async saveWithLinks(
    booking: PersistedBooking,
    itemIds: readonly string[] | undefined,
    previous?: PersistedBooking,
  ) {
    const row = this.toRow(booking)
    const write = previous ? buildUpdate : buildInsert
    await this.db.executeBatch(
      [
        write(this.tableName, row),
        ...(itemIds === undefined ? [] : linkStatements(booking.id, itemIds)),
      ],
      async (reader) => {
        if (previous) {
          const [current] = await reader.execute(
            'SELECT * FROM bookings WHERE id = ?',
            [booking.id],
          )
          if (
            !current ||
            JSON.stringify(this.fromRow(current)) !==
              JSON.stringify(previous) ||
            booking.trip_id !== previous.trip_id
          ) {
            throw new PlainError('This booking changed. Open it again.')
          }
        }
        if (itemIds?.length) {
          const [count] = await reader.execute(
            `SELECT COUNT(*) AS n FROM items JOIN days ON days.id=items.day_id WHERE days.trip_id=? AND items.id IN (${itemIds.map(() => '?').join(',')})`,
            [booking.trip_id, ...itemIds],
          )
          if (count?.['n'] !== itemIds.length)
            throw new PlainError('The stops changed. Open this booking again.')
        }
      },
    )
    return this.fromRow(row)
  }

  async findByTripId(tripId: string): Promise<PersistedBooking[]> {
    const rows = await this.db.execute(
      `SELECT * FROM bookings WHERE trip_id = ? ORDER BY COALESCE(date_start, '9999-12-31T23:59:59.999Z'), updated_at, id`,
      [tripId],
    )
    return rows.map((row) => this.fromRow(row))
  }
}
