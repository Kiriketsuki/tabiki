import { describe, expect, it, vi } from 'vitest'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { pinsTableMigration } from '@/shared/db/migrations/003-pins-table'

describe('Migration v3: pins table', () => {
  it('has version 3', () => {
    expect(pinsTableMigration.version).toBe(3)
  })

  it('has a non-empty name', () => {
    expect(pinsTableMigration.name).toBeTruthy()
    expect(typeof pinsTableMigration.name).toBe('string')
  })

  describe('up()', () => {
    it('creates the pins table and its indexes in one batch', async () => {
      const adapter = makeMockAdapter()
      await pinsTableMigration.up(adapter)

      expect(adapter.executeBatch).toHaveBeenCalledOnce()
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      expect(statements).toHaveLength(4)
    })

    it('creates the pins table with map persistence columns', async () => {
      const adapter = makeMockAdapter()
      await pinsTableMigration.up(adapter)

      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      const sql = statements[0].sql

      expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS pins/)
      expect(sql).toMatch(/trip_id TEXT NOT NULL/)
      expect(sql).toMatch(/source TEXT NOT NULL CHECK/)
      expect(sql).toMatch(/day_id TEXT/)
      expect(sql).toMatch(/sort_order INTEGER/)
      expect(sql).toMatch(/lat REAL NOT NULL/)
      expect(sql).toMatch(/lng REAL NOT NULL/)
      expect(sql).toMatch(/poi_data TEXT/)
      expect(sql).toMatch(/FOREIGN KEY.*trip_id.*REFERENCES trips.*id/)
      expect(sql).toMatch(/FOREIGN KEY.*day_id.*REFERENCES days.*id/)
    })

    it('creates indexes for trip, day, and source lookups', async () => {
      const adapter = makeMockAdapter()
      await pinsTableMigration.up(adapter)

      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      const indexSqls = statements.slice(1).map((statement) => statement.sql)

      expect(indexSqls).toHaveLength(3)
      expect(indexSqls[0]).toMatch(/idx_pins_trip_id/)
      expect(indexSqls[1]).toMatch(/idx_pins_day_id/)
      expect(indexSqls[2]).toMatch(/idx_pins_trip_source/)
    })
  })

  describe('down()', () => {
    it('drops the pins table', async () => {
      const adapter = makeMockAdapter()
      await pinsTableMigration.down(adapter)

      expect(adapter.executeBatch).toHaveBeenCalledOnce()
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      expect(statements).toHaveLength(1)
      expect(statements[0].sql).toMatch(/DROP TABLE IF EXISTS pins/)
    })
  })
})
