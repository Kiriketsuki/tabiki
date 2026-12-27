import { describe, it, expect, vi, beforeEach } from 'vitest'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { DestinationRepository } from '@/domains/trip/repositories/DestinationRepository'
import type { PersistedDestination } from '@/domains/trip/models/persisted'
import { MAX_EXTRA_FIELDS_BYTES } from '@/shared/db/extraFields'
import { ExtraFieldsError } from '@/shared/db/errors'

const sampleDest: PersistedDestination = {
  id: 'dest-abc123',
  trip_id: 'tokyo-2026',
  name: 'Tokyo',
  lat: 35.6762,
  lng: 139.6503,
  country: 'Japan',
  sort_order: 0,
}

const sampleRow: SqliteAdapterRow = {
  id: 'dest-abc123',
  trip_id: 'tokyo-2026',
  name: 'Tokyo',
  lat: 35.6762,
  lng: 139.6503,
  country: 'Japan',
  sort_order: 0,
  extra_fields: null,
}

describe('DestinationRepository', () => {
  let adapter: ISqliteAdapter
  let repo: DestinationRepository

  beforeEach(() => {
    adapter = makeMockAdapter()
    repo = new DestinationRepository(adapter)
  })

  it('has tableName "destinations"', () => {
    expect(repo.tableName).toBe('destinations')
  })

  describe('toRow()', () => {
    it('maps all fields correctly', () => {
      const row = repo.toRow(sampleDest)
      expect(row.id).toBe('dest-abc123')
      expect(row.trip_id).toBe('tokyo-2026')
      expect(row.name).toBe('Tokyo')
      expect(row.lat).toBe(35.6762)
      expect(row.lng).toBe(139.6503)
      expect(row.country).toBe('Japan')
      expect(row.sort_order).toBe(0)
    })

    it('sets country to null when undefined', () => {
      const dest = { ...sampleDest, country: undefined }
      const row = repo.toRow(dest)
      expect(row.country).toBeNull()
    })

    it('serializes extra_fields', () => {
      const dest = { ...sampleDest, custom: 'data' }
      const row = repo.toRow(dest)
      expect(JSON.parse(row.extra_fields as string)).toEqual({ custom: 'data' })
    })

    it('throws ExtraFieldsError on oversized extras', () => {
      const dest = { ...sampleDest, huge: 'x'.repeat(MAX_EXTRA_FIELDS_BYTES) }
      expect(() => repo.toRow(dest)).toThrow(ExtraFieldsError)
    })
  })

  describe('fromRow()', () => {
    it('reconstructs the entity', () => {
      const entity = repo.fromRow(sampleRow)
      expect(entity.id).toBe('dest-abc123')
      expect(entity.trip_id).toBe('tokyo-2026')
      expect(entity.name).toBe('Tokyo')
      expect(entity.lat).toBe(35.6762)
      expect(entity.country).toBe('Japan')
    })

    it('spreads extra_fields onto entity', () => {
      const row = { ...sampleRow, extra_fields: '{"custom":"data"}' }
      const entity = repo.fromRow(row)
      expect(entity.custom).toBe('data')
    })

    it('returns a new object', () => {
      const entity = repo.fromRow(sampleRow)
      expect(entity).not.toBe(sampleRow)
    })
  })

  describe('findByTripId()', () => {
    it('returns destinations ordered by sort_order', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([
        sampleRow,
        { ...sampleRow, id: 'dest-def456', name: 'Osaka', sort_order: 1 },
      ])

      const result = await repo.findByTripId('tokyo-2026')
      expect(result).toHaveLength(2)
      expect(result[0].name).toBe('Tokyo')
      expect(result[1].name).toBe('Osaka')

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/WHERE trip_id = \?/)
      expect(sql).toMatch(/ORDER BY sort_order/)
      expect(params).toEqual(['tokyo-2026'])
    })
  })

  describe('replaceForTrip()', () => {
    it('deletes existing and inserts new in a batch', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([sampleRow]) // findByTripId after replace

      await repo.replaceForTrip('tokyo-2026', [
        {
          trip_id: 'tokyo-2026',
          name: 'Tokyo',
          lat: 35.6762,
          lng: 139.6503,
          country: 'Japan',
          sort_order: 0,
        },
      ])

      expect(adapter.executeBatch).toHaveBeenCalledOnce()
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      expect(statements[0].sql).toMatch(
        /DELETE FROM destinations WHERE trip_id = \?/,
      )
      expect(statements[1].sql).toMatch(/INSERT INTO destinations/)
    })

    it('handles empty destinations array (delete only)', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([])

      await repo.replaceForTrip('tokyo-2026', [])

      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      expect(statements).toHaveLength(1)
      expect(statements[0].sql).toMatch(/DELETE/)
    })
  })
})
