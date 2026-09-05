import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type { PersistedBookingAttachment } from '@/domains/booking/models/persisted'
import {
  bookingAttachmentFromRow,
  bookingAttachmentToRow,
} from '@/domains/booking/mappers/row-fns'

export class BookingAttachmentRepository extends BaseRepository<PersistedBookingAttachment> {
  readonly tableName = 'booking_attachments'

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
