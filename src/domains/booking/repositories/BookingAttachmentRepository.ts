import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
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

  async referencedPaths(): Promise<Set<string>> {
    // Migration 7 keeps recovery copies of rows that lost their booking.
    const rows = await this.db.execute(`
      SELECT file_path, thumbnail_path FROM booking_attachments
      UNION ALL
      SELECT json_extract(row, '$.file_path'), json_extract(row, '$.thumbnail_path')
      FROM _removed_rows WHERE table_name = 'booking_attachments'`)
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
