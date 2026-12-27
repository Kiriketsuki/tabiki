import { describe, it, expect, vi, beforeEach } from 'vitest'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { DayRepository } from '@/domains/trip/repositories/DayRepository'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { MAX_EXTRA_FIELDS_BYTES } from '@/shared/db/extraFields'
import { ExtraFieldsError } from '@/shared/db/errors'

const sampleDay: PersistedDay = {
  id: 'day-abc123',
  trip_id: 'tokyo-2026',
  format_version: '1.0',
  date: '2026-04-01',
  day_number: 1,
  title: 'Arrival Day',
  cities: ['Tokyo'],
  body: '# Day 1',
}

const sampleRow: SqliteAdapterRow = {
  id: 'day-abc123',
  trip_id: 'tokyo-2026',
  format_version: '1.0',
  date: '2026-04-01',
  day_number: 1,
  title: 'Arrival Day',
  cities: '["Tokyo"]',
  body: '# Day 1',
  extra_fields: null,
}

describe('DayRepository', () => {
  let adapter: ISqliteAdapter
  let repo: DayRepository

  beforeEach(() => {
    adapter = makeMockAdapter()
    repo = new DayRepository(adapter)
  })

  it('has tableName "days"', () => {
    expect(repo.tableName).toBe('days')
  })

  describe('toRow()', () => {
    it('serializes cities as JSON string', () => {
      const row = repo.toRow(sampleDay)
      expect(row.cities).toBe('["Tokyo"]')
    })

    it('sets cities to null when undefined', () => {
      const day = { ...sampleDay, cities: undefined }
      const row = repo.toRow(day)
      expect(row.cities).toBeNull()
    })

    it('sets title to null when undefined', () => {
      const day = { ...sampleDay, title: undefined }
      const row = repo.toRow(day)
      expect(row.title).toBeNull()
    })

    it('maps all fields correctly', () => {
      const row = repo.toRow(sampleDay)
      expect(row.id).toBe('day-abc123')
      expect(row.trip_id).toBe('tokyo-2026')
      expect(row.format_version).toBe('1.0')
      expect(row.date).toBe('2026-04-01')
      expect(row.day_number).toBe(1)
    })

    it('throws ExtraFieldsError on oversized extras', () => {
      const day = { ...sampleDay, huge: 'x'.repeat(MAX_EXTRA_FIELDS_BYTES) }
      expect(() => repo.toRow(day)).toThrow(ExtraFieldsError)
    })
  })

  describe('fromRow()', () => {
    it('parses cities from JSON string', () => {
      const entity = repo.fromRow(sampleRow)
      expect(entity.cities).toEqual(['Tokyo'])
    })

    it('returns undefined cities when null in DB', () => {
      const row = { ...sampleRow, cities: null }
      const entity = repo.fromRow(row)
      expect(entity.cities).toBeUndefined()
    })

    it('returns undefined cities when DB contains malformed JSON', () => {
      const row = { ...sampleRow, cities: '{not valid json' }
      const entity = repo.fromRow(row)
      expect(entity.cities).toBeUndefined()
    })

    it('returns a new object', () => {
      const entity = repo.fromRow(sampleRow)
      expect(entity).not.toBe(sampleRow)
    })

    it('spreads extra_fields', () => {
      const row = { ...sampleRow, extra_fields: '{"weather":"sunny"}' }
      const entity = repo.fromRow(row)
      expect(entity.weather).toBe('sunny')
    })
  })

  describe('findByTripId()', () => {
    it('returns days ordered by day_number', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([
        sampleRow,
        { ...sampleRow, id: 'day-def456', day_number: 2, date: '2026-04-02' },
      ])

      const result = await repo.findByTripId('tokyo-2026')
      expect(result).toHaveLength(2)

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/WHERE trip_id = \?/)
      expect(sql).toMatch(/ORDER BY day_number/)
      expect(params).toEqual(['tokyo-2026'])
    })
  })

  describe('findWithItems()', () => {
    it('returns day and items', async () => {
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([sampleRow]) // day query
        .mockResolvedValueOnce([
          {
            id: 'i1',
            day_id: 'day-abc123',
            type: 'activity',
            name: 'Temple visit',
            time_start: '09:00',
            time_end: null,
            duration: 60,
            category: 'sightseeing',
            booked: 0,
            sort_order: 0,
            location_name: 'Senso-ji',
            location_address: null,
            location_lat: 35.7148,
            location_lng: 139.7967,
            location_place_id: null,
            cost_amount: 0,
            cost_currency: 'JPY',
            extra_fields: null,
          },
        ]) // items query

      const result = await repo.findWithItems('day-abc123')
      expect(result).not.toBeNull()
      expect(result!.day.id).toBe('day-abc123')
      expect(result!.items).toHaveLength(1)
      expect(result!.items[0].name).toBe('Temple visit')
      expect(result!.items[0].location?.name).toBe('Senso-ji')
    })

    it('returns null when day not found', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([])
      const result = await repo.findWithItems('nonexistent')
      expect(result).toBeNull()
    })
  })
})
