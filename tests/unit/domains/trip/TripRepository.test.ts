import { describe, it, expect, vi, beforeEach } from 'vitest'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import type { PersistedTrip } from '@/domains/trip/models/persisted'
import { MAX_EXTRA_FIELDS_BYTES } from '@/shared/db/extraFields'
import { ExtraFieldsError } from '@/shared/db/errors'

const sampleTrip: PersistedTrip = {
  id: 'tokyo-2026',
  slug: 'tokyo-2026',
  format_version: '1.0',
  name: 'Tokyo 2026',
  start_date: '2026-04-01',
  end_date: '2026-04-10',
  home_currency: 'SGD',
  status: 'planning',
  body: '# My Trip',
  created_at: '2026-03-25T00:00:00.000Z',
  updated_at: '2026-03-25T00:00:00.000Z',
}

const sampleRow: SqliteAdapterRow = {
  id: 'tokyo-2026',
  format_version: '1.0',
  name: 'Tokyo 2026',
  start_date: '2026-04-01',
  end_date: '2026-04-10',
  home_currency: 'SGD',
  status: 'planning',
  body: '# My Trip',
  extra_fields: null,
  created_at: '2026-03-25T00:00:00.000Z',
  updated_at: '2026-03-25T00:00:00.000Z',
}

describe('TripRepository', () => {
  let adapter: ISqliteAdapter
  let repo: TripRepository

  beforeEach(() => {
    adapter = makeMockAdapter()
    repo = new TripRepository(adapter)
  })

  it('has tableName "trips"', () => {
    expect(repo.tableName).toBe('trips')
  })

  describe('toRow()', () => {
    it('maps slug to id and omits slug from row', () => {
      const row = repo.toRow(sampleTrip)
      expect(row.id).toBe('tokyo-2026')
      expect(row).not.toHaveProperty('slug')
    })

    it('maps all trip fields to row columns', () => {
      const row = repo.toRow(sampleTrip)
      expect(row.format_version).toBe('1.0')
      expect(row.name).toBe('Tokyo 2026')
      expect(row.start_date).toBe('2026-04-01')
      expect(row.end_date).toBe('2026-04-10')
      expect(row.home_currency).toBe('SGD')
      expect(row.status).toBe('planning')
      expect(row.body).toBe('# My Trip')
    })

    it('serializes extra_fields as null when no extras', () => {
      const row = repo.toRow(sampleTrip)
      expect(row.extra_fields).toBeNull()
    })

    it('serializes extra_fields as JSON when present', () => {
      const trip = { ...sampleTrip, custom_note: 'hello' }
      const row = repo.toRow(trip)
      expect(JSON.parse(row.extra_fields as string)).toEqual({
        custom_note: 'hello',
      })
    })

    it('throws ExtraFieldsError when extra_fields exceed 4KB', () => {
      const trip = { ...sampleTrip, huge: 'x'.repeat(MAX_EXTRA_FIELDS_BYTES) }
      expect(() => repo.toRow(trip)).toThrow(ExtraFieldsError)
    })
  })

  describe('fromRow()', () => {
    it('maps id to both id and slug', () => {
      const entity = repo.fromRow(sampleRow)
      expect(entity.id).toBe('tokyo-2026')
      expect(entity.slug).toBe('tokyo-2026')
    })

    it('reconstructs all fields', () => {
      const entity = repo.fromRow(sampleRow)
      expect(entity.format_version).toBe('1.0')
      expect(entity.name).toBe('Tokyo 2026')
      expect(entity.status).toBe('planning')
      expect(entity.body).toBe('# My Trip')
    })

    it('spreads deserialized extra_fields onto the entity', () => {
      const rowWithExtras = {
        ...sampleRow,
        extra_fields: '{"custom_note":"hello"}',
      }
      const entity = repo.fromRow(rowWithExtras)
      expect(entity.custom_note).toBe('hello')
    })

    it('returns a new object (immutable)', () => {
      const entity = repo.fromRow(sampleRow)
      expect(entity).not.toBe(sampleRow)
    })
  })

  describe('create()', () => {
    it('injects created_at and updated_at timestamps', async () => {
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([]) // INSERT
        .mockResolvedValueOnce([sampleRow]) // findById re-read

      const result = await repo.create(sampleTrip)
      const insertCall = vi.mocked(adapter.execute).mock.calls[0]
      expect(insertCall[0]).toMatch(/INSERT INTO trips/)

      expect(result.created_at).toBeDefined()
      expect(result.updated_at).toBeDefined()
    })

    it('throws if id !== slug on create', async () => {
      const mismatch = { ...sampleTrip, id: 'different-id', slug: 'tokyo-2026' }
      await expect(repo.create(mismatch)).rejects.toThrow(
        'PersistedTrip.id must equal PersistedTrip.slug',
      )
    })
  })

  describe('update()', () => {
    it('throws if id !== slug on update', async () => {
      const mismatch = { ...sampleTrip, id: 'different-id', slug: 'tokyo-2026' }
      await expect(repo.update(mismatch)).rejects.toThrow(
        'PersistedTrip.id must equal PersistedTrip.slug',
      )
    })

    it('refreshes updated_at', async () => {
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([]) // UPDATE
        .mockResolvedValueOnce([sampleRow]) // findById re-read

      await repo.update(sampleTrip)
      const updateCall = vi.mocked(adapter.execute).mock.calls[0]
      expect(updateCall[0]).toMatch(/UPDATE trips SET/)
    })
  })

  describe('findByTag()', () => {
    it('queries trip_tags join and returns trips', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([sampleRow])
      const result = await repo.findByTag('asia')

      expect(adapter.execute).toHaveBeenCalledOnce()
      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/trip_tags/)
      expect(sql).toMatch(/JOIN/)
      expect(params).toEqual(['asia'])
      expect(result).toHaveLength(1)
      expect(result[0].slug).toBe('tokyo-2026')
    })
  })

  describe('findByDestinationCountry()', () => {
    it('queries destinations join and returns trips', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([sampleRow])
      const result = await repo.findByDestinationCountry('Japan')

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/destinations/)
      expect(sql).toMatch(/JOIN/)
      expect(params).toEqual(['Japan'])
      expect(result).toHaveLength(1)
    })
  })

  describe('findWithDestinations()', () => {
    it('returns trip and destinations', async () => {
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([sampleRow]) // trip query
        .mockResolvedValueOnce([
          {
            id: 'd1',
            trip_id: 'tokyo-2026',
            name: 'Tokyo',
            lat: 35.6762,
            lng: 139.6503,
            country: 'Japan',
            sort_order: 0,
            extra_fields: null,
          },
        ]) // destinations query

      const result = await repo.findWithDestinations('tokyo-2026')
      expect(result).not.toBeNull()
      expect(result!.trip.slug).toBe('tokyo-2026')
      expect(result!.destinations).toHaveLength(1)
      expect(result!.destinations[0].name).toBe('Tokyo')
    })

    it('returns null when trip not found', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([])
      const result = await repo.findWithDestinations('nonexistent')
      expect(result).toBeNull()
    })
  })

  describe('findWithEverything()', () => {
    it('assembles full trip graph from sequential queries', async () => {
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([sampleRow]) // trip
        .mockResolvedValueOnce([
          {
            id: 'd1',
            trip_id: 'tokyo-2026',
            name: 'Tokyo',
            lat: 35.6762,
            lng: 139.6503,
            country: 'Japan',
            sort_order: 0,
            extra_fields: null,
          },
        ]) // destinations
        .mockResolvedValueOnce([
          {
            id: 'day1',
            trip_id: 'tokyo-2026',
            format_version: '1.0',
            date: '2026-04-01',
            day_number: 1,
            title: null,
            cities: null,
            body: '',
            extra_fields: null,
          },
        ]) // days
        .mockResolvedValueOnce([
          {
            id: 'i1',
            day_id: 'day1',
            type: 'activity',
            name: 'Visit temple',
            time_start: null,
            time_end: null,
            duration: null,
            category: null,
            booked: null,
            sort_order: 0,
            location_name: null,
            location_address: null,
            location_lat: null,
            location_lng: null,
            location_place_id: null,
            cost_amount: null,
            cost_currency: null,
            extra_fields: null,
          },
        ]) // items
        .mockResolvedValueOnce([{ tag: 'asia' }]) // tags
        .mockResolvedValueOnce([
          {
            id: 'pin-1',
            trip_id: 'tokyo-2026',
            source: 'poi',
            day_id: null,
            sort_order: null,
            lat: 35.6762,
            lng: 139.6503,
            name: 'Coffee stop',
            address: null,
            place_id: null,
            poi_data: null,
            created_at: '2026-04-01T00:00:00.000Z',
            updated_at: '2026-04-01T00:00:00.000Z',
          },
        ]) // pins

      const result = await repo.findWithEverything('tokyo-2026')
      expect(result).not.toBeNull()
      expect(result!.trip.slug).toBe('tokyo-2026')
      expect(result!.destinations).toHaveLength(1)
      expect(result!.days).toHaveLength(1)
      expect(result!.items).toHaveLength(1)
      expect(result!.pins).toHaveLength(1)
      expect(result!.tags).toEqual(['asia'])
    })

    it('returns null when trip not found', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([])
      const result = await repo.findWithEverything('nonexistent')
      expect(result).toBeNull()
    })
  })
})
