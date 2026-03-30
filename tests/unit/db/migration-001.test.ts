import { describe, it, expect, vi } from 'vitest'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { initialSchema } from '@/shared/db/migrations/001-initial-schema'

describe('Migration v1: initial schema', () => {
  it('has version 1', () => {
    expect(initialSchema.version).toBe(1)
  })

  it('has a non-empty name', () => {
    expect(initialSchema.name).toBeTruthy()
    expect(typeof initialSchema.name).toBe('string')
  })

  describe('up()', () => {
    it('calls executeBatch exactly once', async () => {
      const adapter = makeMockAdapter()
      await initialSchema.up(adapter)
      expect(adapter.executeBatch).toHaveBeenCalledOnce()
    })

    it('creates 5 tables and 6 indexes (11 statements)', async () => {
      const adapter = makeMockAdapter()
      await initialSchema.up(adapter)

      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      expect(statements).toHaveLength(11)
    })

    it('creates trips table with IF NOT EXISTS', async () => {
      const adapter = makeMockAdapter()
      await initialSchema.up(adapter)

      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      const tripsSql = statements[0].sql
      expect(tripsSql).toMatch(/CREATE TABLE IF NOT EXISTS trips/)
      expect(tripsSql).toMatch(/id TEXT PRIMARY KEY/)
      expect(tripsSql).toMatch(/format_version TEXT NOT NULL/)
      expect(tripsSql).toMatch(/name TEXT NOT NULL/)
      expect(tripsSql).toMatch(/start_date TEXT NOT NULL/)
      expect(tripsSql).toMatch(/end_date TEXT NOT NULL/)
      expect(tripsSql).toMatch(/home_currency TEXT NOT NULL/)
      expect(tripsSql).toMatch(/status TEXT NOT NULL DEFAULT 'planning'/)
      expect(tripsSql).toMatch(/body TEXT NOT NULL DEFAULT ''/)
      expect(tripsSql).toMatch(/extra_fields TEXT/)
      expect(tripsSql).toMatch(/created_at TEXT NOT NULL/)
      expect(tripsSql).toMatch(/updated_at TEXT NOT NULL/)
    })

    it('creates destinations table with FK to trips', async () => {
      const adapter = makeMockAdapter()
      await initialSchema.up(adapter)

      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      const sql = statements[1].sql
      expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS destinations/)
      expect(sql).toMatch(/trip_id TEXT NOT NULL/)
      expect(sql).toMatch(/FOREIGN KEY.*trip_id.*REFERENCES trips.*id/)
      expect(sql).toMatch(/ON DELETE CASCADE/)
    })

    it('creates days table with FK to trips', async () => {
      const adapter = makeMockAdapter()
      await initialSchema.up(adapter)

      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      const sql = statements[2].sql
      expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS days/)
      expect(sql).toMatch(/trip_id TEXT NOT NULL/)
      expect(sql).toMatch(/FOREIGN KEY.*trip_id.*REFERENCES trips.*id/)
      expect(sql).toMatch(/ON DELETE CASCADE/)
    })

    it('creates items table with FK to days and flattened location/cost columns', async () => {
      const adapter = makeMockAdapter()
      await initialSchema.up(adapter)

      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      const sql = statements[3].sql
      expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS items/)
      expect(sql).toMatch(/day_id TEXT NOT NULL/)
      expect(sql).toMatch(/FOREIGN KEY.*day_id.*REFERENCES days.*id/)
      expect(sql).toMatch(/ON DELETE CASCADE/)
      expect(sql).toMatch(/location_name TEXT/)
      expect(sql).toMatch(/location_lat REAL/)
      expect(sql).toMatch(/location_lng REAL/)
      expect(sql).toMatch(/cost_amount REAL/)
      expect(sql).toMatch(/cost_currency TEXT/)
    })

    it('creates trip_tags table with composite PK', async () => {
      const adapter = makeMockAdapter()
      await initialSchema.up(adapter)

      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      const sql = statements[4].sql
      expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS trip_tags/)
      expect(sql).toMatch(/PRIMARY KEY.*trip_id.*tag/)
      expect(sql).toMatch(/FOREIGN KEY.*trip_id.*REFERENCES trips.*id/)
      expect(sql).toMatch(/ON DELETE CASCADE/)
    })

    it('creates all 6 indexes', async () => {
      const adapter = makeMockAdapter()
      await initialSchema.up(adapter)

      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      const indexStatements = statements.slice(5)
      expect(indexStatements).toHaveLength(6)

      const indexSqls = indexStatements.map((s) => s.sql)
      expect(indexSqls[0]).toMatch(
        /CREATE INDEX IF NOT EXISTS.*destinations.*trip_id/,
      )
      expect(indexSqls[1]).toMatch(
        /CREATE INDEX IF NOT EXISTS.*destinations.*country/,
      )
      expect(indexSqls[2]).toMatch(
        /CREATE INDEX IF NOT EXISTS.*days.*trip_id.*day_number/,
      )
      expect(indexSqls[3]).toMatch(/CREATE INDEX IF NOT EXISTS.*items.*day_id/)
      expect(indexSqls[4]).toMatch(
        /CREATE INDEX IF NOT EXISTS.*items.*cost_currency/,
      )
      expect(indexSqls[5]).toMatch(/CREATE INDEX IF NOT EXISTS.*trip_tags.*tag/)
    })
  })

  describe('down()', () => {
    it('drops tables in reverse dependency order', async () => {
      const adapter = makeMockAdapter()
      await initialSchema.down(adapter)

      expect(adapter.executeBatch).toHaveBeenCalledOnce()
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      expect(statements).toHaveLength(5)

      expect(statements[0].sql).toMatch(/DROP TABLE IF EXISTS trip_tags/)
      expect(statements[1].sql).toMatch(/DROP TABLE IF EXISTS items/)
      expect(statements[2].sql).toMatch(/DROP TABLE IF EXISTS days/)
      expect(statements[3].sql).toMatch(/DROP TABLE IF EXISTS destinations/)
      expect(statements[4].sql).toMatch(/DROP TABLE IF EXISTS trips/)
    })
  })
})
