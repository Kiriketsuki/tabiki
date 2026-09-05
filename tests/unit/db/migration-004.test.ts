import { describe, expect, it, vi } from 'vitest'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { bookingsTableMigration } from '@/shared/db/migrations/004-bookings-tables'

describe('Migration v4: bookings table', () => {
  it('has version 4', () => {
    expect(bookingsTableMigration.version).toBe(4)
  })

  it('has a non-empty name', () => {
    expect(bookingsTableMigration.name).toBeTruthy()
    expect(typeof bookingsTableMigration.name).toBe('string')
  })

  describe('up()', () => {
    it('creates bookings tables and indexes in one batch', async () => {
      const adapter = makeMockAdapter()
      await bookingsTableMigration.up(adapter)

      expect(adapter.executeBatch).toHaveBeenCalledOnce()
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      expect(statements).toHaveLength(8)
    })

    it('creates bookings, links, and attachment tables', async () => {
      const adapter = makeMockAdapter()
      await bookingsTableMigration.up(adapter)

      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]

      expect(statements[0].sql).toMatch(/CREATE TABLE IF NOT EXISTS bookings/)
      expect(statements[0].sql).toMatch(/trip_id TEXT NOT NULL/)
      expect(statements[0].sql).toMatch(/extra_fields TEXT/)
      expect(statements[4].sql).toMatch(
        /CREATE TABLE IF NOT EXISTS booking_item_links/,
      )
      expect(statements[6].sql).toMatch(
        /CREATE TABLE IF NOT EXISTS booking_attachments/,
      )
      expect(statements[6].sql).toMatch(/kind TEXT NOT NULL CHECK/)
      expect(statements[6].sql).toMatch(
        /FOREIGN KEY.*booking_id.*REFERENCES bookings.*id/,
      )
    })
  })

  describe('down()', () => {
    it('drops the tables in reverse dependency order', async () => {
      const adapter = makeMockAdapter()
      await bookingsTableMigration.down(adapter)

      expect(adapter.executeBatch).toHaveBeenCalledOnce()
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      expect(statements.map((statement) => statement.sql)).toEqual([
        'DROP TABLE IF EXISTS booking_attachments',
        'DROP TABLE IF EXISTS booking_item_links',
        'DROP TABLE IF EXISTS bookings',
      ])
    })
  })
})
