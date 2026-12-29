import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow, SqliteReader } from '@/shared/db/SqliteAdapter'
import type { PersistedBookingAttachment } from '@/domains/booking/models/persisted'
import {
  bookingAttachmentFromRow,
  bookingAttachmentToRow,
} from '@/domains/booking/mappers/row-fns'

export class BookingAttachmentRepository extends BaseRepository<PersistedBookingAttachment> {
  readonly tableName = 'booking_attachments'

  async hasTrips(): Promise<boolean> {
    const rows = await this.db.execute('SELECT 1 FROM trips LIMIT 1')
    return rows.length > 0
  }

  async hasPdf(): Promise<boolean> {
    const rows = await this.db.execute(
      `SELECT 1 FROM booking_attachments
       WHERE mime_type = 'application/pdf' OR lower(filename) LIKE '%.pdf' LIMIT 1`,
    )
    return rows.length > 0
  }

  async referencedPaths(reader?: SqliteReader): Promise<Set<string>> {
    // Migration 7 keeps recovery copies of rows that lost their booking.
    const query = `
      SELECT file_path, thumbnail_path FROM booking_attachments
      UNION ALL
      SELECT json_extract(row, '$.file_path'), json_extract(row, '$.thumbnail_path')
      FROM _removed_rows WHERE table_name = 'booking_attachments'`
    const rows = await (reader ?? this.db).execute(query)
    if (reader) {
      const count = await reader.execute(
        `SELECT count(*) AS total FROM (${query})`,
      )
      if (
        count.length !== 1 ||
        count[0].total !== rows.length ||
        rows.some(
          ({ file_path, thumbnail_path }) =>
            typeof file_path !== 'string' ||
            !file_path ||
            (thumbnail_path !== null && typeof thumbnail_path !== 'string'),
        )
      )
        throw new Error('The phone did not give a full list of ticket files.')
    }
    const keep = new Set<string>()
    for (const row of rows) {
      for (const path of [row.file_path, row.thumbnail_path]) {
        if (typeof path === 'string') {
          keep.add(path)
          keep.add(path.split('/').filter(Boolean).join('/'))
        }
      }
    }
    return keep
  }

  toRow(entity: PersistedBookingAttachment): Record<string, unknown> {
    return bookingAttachmentToRow(entity)
  }

  fromRow(row: SqliteAdapterRow): PersistedBookingAttachment {
    return bookingAttachmentFromRow(row)
  }

  async create(
    entity: PersistedBookingAttachment,
  ): Promise<PersistedBookingAttachment> {
    const now = new Date().toISOString()
    return super.create({
      ...entity,
      created_at: entity.created_at || now,
    })
  }

  /** The files of the open trip, and of each trip with a day in this period. */
  async findForTravel(
    from: string,
    until: string,
    openTripId = '',
  ): Promise<PersistedBookingAttachment[]> {
    const rows = await this.db.execute(
      `SELECT files.* FROM booking_attachments AS files
       JOIN bookings ON bookings.id = files.booking_id
       JOIN trips ON trips.id = bookings.trip_id
       WHERE trips.id = ? OR (trips.start_date <= ? AND trips.end_date >= ?)
       ORDER BY trips.id <> ?, trips.start_date, files.created_at, files.id`,
      [openTripId, until, from, openTripId],
    )
    return rows.map((row) => this.fromRow(row))
  }

  async findByBookingId(
    bookingId: string,
  ): Promise<PersistedBookingAttachment[]> {
    const rows = await this.db.execute(
      `SELECT * FROM booking_attachments WHERE booking_id = ? ORDER BY created_at, id`,
      [bookingId],
    )
    return rows.map((row) => this.fromRow(row))
  }
}
