import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type { PersistedBookingItemLink } from '@/domains/booking/models/persisted'
import {
  bookingItemLinkFromRow,
  bookingItemLinkToRow,
} from '@/domains/booking/mappers/row-fns'

export class BookingItemLinkRepository {
  constructor(private readonly db: ISqliteAdapter) {}

  async link(
    link: PersistedBookingItemLink,
  ): Promise<PersistedBookingItemLink> {
    const row = bookingItemLinkToRow(link)
    await this.db.execute(
      `INSERT OR IGNORE INTO booking_item_links (booking_id, item_id) VALUES (?, ?)`,
      [row['booking_id'], row['item_id']],
    )
    return link
  }

  async unlink(bookingId: string, itemId: string): Promise<void> {
    await this.db.execute(
      `DELETE FROM booking_item_links WHERE booking_id = ? AND item_id = ?`,
      [bookingId, itemId],
    )
  }

  async replaceLinks(
    bookingId: string,
    itemIds: readonly string[],
  ): Promise<void> {
    await this.db.executeBatch(linkStatements(bookingId, itemIds))
  }

  async findByBookingId(
    bookingId: string,
  ): Promise<PersistedBookingItemLink[]> {
    const rows = await this.db.execute(
      `SELECT * FROM booking_item_links WHERE booking_id = ? ORDER BY item_id`,
      [bookingId],
    )
    return rows.map((row) => bookingItemLinkFromRow(row))
  }

  async findByItemId(itemId: string): Promise<PersistedBookingItemLink[]> {
    const rows = await this.db.execute(
      `SELECT * FROM booking_item_links WHERE item_id = ? ORDER BY booking_id`,
      [itemId],
    )
    return rows.map((row) => bookingItemLinkFromRow(row))
  }

  async deleteByBookingId(bookingId: string): Promise<void> {
    await this.db.execute(
      `DELETE FROM booking_item_links WHERE booking_id = ?`,
      [bookingId],
    )
  }
}

export function linkStatements(bookingId: string, itemIds: readonly string[]) {
  return [
    {
      sql: `DELETE FROM booking_item_links WHERE booking_id = ?`,
      params: [bookingId],
    },
    ...itemIds.map((itemId) => ({
      sql: `INSERT INTO booking_item_links (booking_id, item_id) VALUES (?, ?)`,
      params: [bookingId, itemId],
    })),
  ]
}
