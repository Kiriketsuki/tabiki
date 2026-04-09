import { describe, expect, it, vi } from 'vitest'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { routesTableMigration } from '@/shared/db/migrations/002-routes-table'

describe('Migration v2: routes table', () => {
  it('has version 2', () => {
    expect(routesTableMigration.version).toBe(2)
  })

  it('has a non-empty name', () => {
    expect(routesTableMigration.name).toBeTruthy()
    expect(typeof routesTableMigration.name).toBe('string')
  })

  describe('up()', () => {
    it('creates the routes table and its indexes in one batch', async () => {
      const adapter = makeMockAdapter()
      await routesTableMigration.up(adapter)

      expect(adapter.executeBatch).toHaveBeenCalledOnce()
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      expect(statements).toHaveLength(5)
    })

    it('creates the routes table with persistence columns', async () => {
      const adapter = makeMockAdapter()
      await routesTableMigration.up(adapter)

      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      const sql = statements[0].sql

      expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS routes/)
      expect(sql).toMatch(/trip_id TEXT NOT NULL/)
      expect(sql).toMatch(/from_item_id TEXT NOT NULL/)
      expect(sql).toMatch(/to_item_id TEXT NOT NULL/)
      expect(sql).toMatch(/mode TEXT NOT NULL/)
      expect(sql).toMatch(/mode_override INTEGER NOT NULL DEFAULT 0/)
      expect(sql).toMatch(/distance_m REAL NOT NULL/)
      expect(sql).toMatch(/duration_s REAL NOT NULL/)
      expect(sql).toMatch(/geometry TEXT/)
      expect(sql).toMatch(/source TEXT NOT NULL/)
      expect(sql).toMatch(/cross_day INTEGER NOT NULL DEFAULT 0/)
      expect(sql).toMatch(/stale INTEGER NOT NULL DEFAULT 0/)
      expect(sql).toMatch(/FOREIGN KEY.*trip_id.*REFERENCES trips.*id/)
      expect(sql).toMatch(/FOREIGN KEY.*from_item_id.*REFERENCES items.*id/)
      expect(sql).toMatch(/FOREIGN KEY.*to_item_id.*REFERENCES items.*id/)
    })

    it('creates indexes for trip and item lookups', async () => {
      const adapter = makeMockAdapter()
      await routesTableMigration.up(adapter)

      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      const indexSqls = statements.slice(1).map((statement) => statement.sql)

      expect(indexSqls).toHaveLength(4)
      expect(indexSqls[0]).toMatch(/idx_routes_trip_id/)
      expect(indexSqls[1]).toMatch(/idx_routes_from_item/)
      expect(indexSqls[2]).toMatch(/idx_routes_to_item/)
      expect(indexSqls[3]).toMatch(/idx_routes_pair/)
    })
  })

  describe('down()', () => {
    it('drops the routes table', async () => {
      const adapter = makeMockAdapter()
      await routesTableMigration.down(adapter)

      expect(adapter.executeBatch).toHaveBeenCalledOnce()
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      expect(statements).toHaveLength(1)
      expect(statements[0].sql).toMatch(/DROP TABLE IF EXISTS routes/)
    })
  })
})
