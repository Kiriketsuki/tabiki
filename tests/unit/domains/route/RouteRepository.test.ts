import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { RouteRepository } from '@/domains/route/repositories/RouteRepository'
import { routeToRow, routeFromRow } from '@/domains/route/mappers/row-fns'
import type { PersistedRoute } from '@/domains/route/models/persisted'

const sampleRoute: PersistedRoute = {
  id: 'japan-2026:item-1:item-2',
  trip_id: 'japan-2026',
  from_item_id: 'item-1',
  to_item_id: 'item-2',
  from_day_id: 'day-1',
  to_day_id: 'day-1',
  mode: 'walk',
  mode_override: false,
  distance_m: 1200,
  duration_s: 900,
  geometry: {
    type: 'LineString',
    coordinates: [
      [139.7454, 35.6586],
      [139.7044, 35.6932],
    ],
  },
  source: 'ors',
  cross_day: false,
  stale: false,
  created_at: '2026-04-01T00:00:00.000Z',
  updated_at: '2026-04-01T00:00:00.000Z',
}

const sampleRow: SqliteAdapterRow = {
  id: 'japan-2026:item-1:item-2',
  trip_id: 'japan-2026',
  from_item_id: 'item-1',
  to_item_id: 'item-2',
  from_day_id: 'day-1',
  to_day_id: 'day-1',
  mode: 'walk',
  mode_override: 0,
  distance_m: 1200,
  duration_s: 900,
  geometry:
    '{"type":"LineString","coordinates":[[139.7454,35.6586],[139.7044,35.6932]]}',
  source: 'ors',
  cross_day: 0,
  stale: 0,
  created_at: '2026-04-01T00:00:00.000Z',
  updated_at: '2026-04-01T00:00:00.000Z',
}

describe('RouteRepository', () => {
  let adapter: ISqliteAdapter
  let repo: RouteRepository

  beforeEach(() => {
    adapter = makeMockAdapter()
    repo = new RouteRepository(adapter)
  })

  it('has tableName "routes"', () => {
    expect(repo.tableName).toBe('routes')
  })

  describe('toRow()', () => {
    it('serializes booleans and geometry', () => {
      const row = repo.toRow({
        ...sampleRoute,
        mode_override: true,
        cross_day: true,
        stale: true,
      })

      expect(row.mode_override).toBe(1)
      expect(row.cross_day).toBe(1)
      expect(row.stale).toBe(1)
      expect(row.geometry).toBe(
        '{"type":"LineString","coordinates":[[139.7454,35.6586],[139.7044,35.6932]]}',
      )
    })

    it('stores null geometry when unavailable', () => {
      const row = repo.toRow({ ...sampleRoute, geometry: null })
      expect(row.geometry).toBeNull()
    })
  })

  describe('fromRow()', () => {
    it('rehydrates booleans and geometry', () => {
      const entity = repo.fromRow(sampleRow)
      expect(entity.mode_override).toBe(false)
      expect(entity.cross_day).toBe(false)
      expect(entity.stale).toBe(false)
      expect(entity.geometry).toEqual(sampleRoute.geometry)
    })

    it('drops invalid geometry payloads', () => {
      const entity = repo.fromRow({
        ...sampleRow,
        geometry: '{"type":"Point"}',
      })
      expect(entity.geometry).toBeNull()
    })
  })

  describe('findByTripId()', () => {
    it('queries by trip_id', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([sampleRow])
      const result = await repo.findByTripId('japan-2026')

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/WHERE trip_id = \?/)
      expect(params).toEqual(['japan-2026'])
      expect(result).toHaveLength(1)
    })
  })

  describe('findByItemPair()', () => {
    it('returns the route for an item pair', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([sampleRow])
      const result = await repo.findByItemPair('japan-2026', 'item-1', 'item-2')

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/from_item_id = \? AND to_item_id = \?/)
      expect(params).toEqual(['japan-2026', 'item-1', 'item-2'])
      expect(result?.id).toBe(sampleRoute.id)
    })

    it('returns null when the pair is missing', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([])
      await expect(
        repo.findByItemPair('japan-2026', 'item-1', 'missing'),
      ).resolves.toBeNull()
    })
  })

  describe('upsert()', () => {
    it('creates when the route does not exist', async () => {
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([]) // findById
        .mockResolvedValueOnce([]) // INSERT
        .mockResolvedValueOnce([sampleRow]) // findById after create

      const result = await repo.upsert(sampleRoute)

      expect(vi.mocked(adapter.execute).mock.calls[1][0]).toMatch(
        /INSERT INTO routes/,
      )
      expect(result.id).toBe(sampleRoute.id)
    })

    it('updates when the route already exists', async () => {
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([sampleRow]) // findById
        .mockResolvedValueOnce([]) // UPDATE
        .mockResolvedValueOnce([sampleRow]) // findById after update

      const result = await repo.upsert({ ...sampleRoute, distance_m: 1400 })

      expect(vi.mocked(adapter.execute).mock.calls[1][0]).toMatch(
        /UPDATE routes SET/,
      )
      expect(result.id).toBe(sampleRoute.id)
    })
  })

  describe('upsertMany()', () => {
    it('persists multiple routes in a single executeBatch call', async () => {
      await repo.upsertMany([
        {
          route: sampleRoute,
          from: { lat: 35.6762, lng: 139.6503 },
          to: { lat: 35.6895, lng: 139.6917 },
        },
        {
          route: {
            ...sampleRoute,
            id: 'japan-2026:item-2:item-3',
            from_item_id: 'item-2',
            to_item_id: 'item-3',
          },
          from: { lat: 35.6895, lng: 139.6917 },
          to: { lat: 35.71, lng: 139.81 },
        },
      ])

      expect(adapter.executeBatch).toHaveBeenCalledTimes(1)
      const [statements] = vi.mocked(adapter.executeBatch).mock.calls[0]
      expect(statements).toHaveLength(2)
      expect(statements[0].sql).toMatch(/ON CONFLICT\(id\) DO UPDATE SET/)
      expect(statements[0].sql).toMatch(/location_lat/)
    })

    it('is a no-op for an empty list', async () => {
      await repo.upsertMany([])
      expect(adapter.executeBatch).not.toHaveBeenCalled()
    })
  })

  describe('deleteMany()', () => {
    it('deletes a batch of routes by id', async () => {
      await repo.deleteMany(['r1', 'r2'])

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/DELETE FROM routes WHERE id IN \(\?, \?\)/)
      expect(params).toEqual(['r1', 'r2'])
    })
  })

  describe('markStale()', () => {
    it('updates the stale flag for a batch', async () => {
      await repo.markStale(['r1', 'r2'], true)

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/UPDATE routes SET stale = \?, updated_at = \?/)
      expect(sql).toMatch(/WHERE id IN \(\?, \?\)/)
      expect(params).toBeDefined()
      expect(params?.[0]).toBe(1)
      expect(params?.slice(2)).toEqual(['r1', 'r2'])
    })
  })

  describe('markStaleByItemId()', () => {
    it('marks routes stale where item is from or to', async () => {
      await repo.markStaleByItemId('item-1', true)

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/UPDATE routes SET stale = \?, updated_at = \?/)
      expect(sql).toMatch(/WHERE from_item_id = \? OR to_item_id = \?/)
      expect(params?.[0]).toBe(1)
      expect(params?.slice(2)).toEqual(['item-1', 'item-1'])
    })
  })

  describe('deleteByTripId()', () => {
    it('deletes all routes for a trip', async () => {
      await repo.deleteByTripId('japan-2026')

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/DELETE FROM routes WHERE trip_id = \?/)
      expect(params).toEqual(['japan-2026'])
    })
  })
})

describe('routeToRow / routeFromRow (standalone mappers)', () => {
  it('routeToRow produces the same output as repo.toRow', () => {
    const adapter = makeMockAdapter()
    const repo = new RouteRepository(adapter)
    expect(routeToRow(sampleRoute)).toEqual(repo.toRow(sampleRoute))
  })

  it('routeFromRow produces the same output as repo.fromRow', () => {
    const adapter = makeMockAdapter()
    const repo = new RouteRepository(adapter)
    expect(routeFromRow(sampleRow)).toEqual(repo.fromRow(sampleRow))
  })
})
