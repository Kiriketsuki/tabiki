import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { TripTagRepository } from '@/domains/trip/repositories/TripTagRepository'

describe('TripTagRepository', () => {
  let adapter: ISqliteAdapter
  let repo: TripTagRepository

  beforeEach(() => {
    adapter = makeMockAdapter()
    repo = new TripTagRepository(adapter)
  })

  describe('findByTripId()', () => {
    it('returns tag names as string array', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([
        { tag: 'asia' },
        { tag: 'food' },
      ])

      const result = await repo.findByTripId('tokyo-2026')
      expect(result).toEqual(['asia', 'food'])

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/SELECT tag FROM trip_tags/)
      expect(sql).toMatch(/WHERE trip_id = \?/)
      expect(sql).toMatch(/ORDER BY tag/)
      expect(params).toEqual(['tokyo-2026'])
    })

    it('returns empty array when no tags', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([])
      const result = await repo.findByTripId('no-tags-trip')
      expect(result).toEqual([])
    })
  })

  describe('replaceForTrip()', () => {
    it('deletes existing tags and inserts new ones in a batch', async () => {
      await repo.replaceForTrip('tokyo-2026', ['asia', 'culture'])

      expect(adapter.executeBatch).toHaveBeenCalledOnce()
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      expect(statements).toHaveLength(3)

      expect(statements[0].sql).toMatch(
        /DELETE FROM trip_tags WHERE trip_id = \?/,
      )
      expect(statements[0].params).toEqual(['tokyo-2026'])
      expect(statements[1].sql).toMatch(/INSERT INTO trip_tags/)
      expect(statements[1].params).toEqual(['tokyo-2026', 'asia'])
      expect(statements[2].params).toEqual(['tokyo-2026', 'culture'])
    })

    it('handles empty tags array (delete only)', async () => {
      await repo.replaceForTrip('tokyo-2026', [])

      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      expect(statements).toHaveLength(1)
      expect(statements[0].sql).toMatch(/DELETE/)
    })
  })

  describe('findTripsByTag()', () => {
    it('returns trip IDs as string array', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([
        { trip_id: 'tokyo-2026' },
        { trip_id: 'osaka-2026' },
      ])

      const result = await repo.findTripsByTag('asia')
      expect(result).toEqual(['tokyo-2026', 'osaka-2026'])

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/SELECT trip_id FROM trip_tags/)
      expect(sql).toMatch(/WHERE tag = \?/)
      expect(params).toEqual(['asia'])
    })
  })
})
