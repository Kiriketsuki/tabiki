import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { PinRepository } from '@/domains/map/repositories/PinRepository'
import { pinFromRow, pinToRow } from '@/domains/map/mappers/pin-row-fns'
import type { PersistedPin } from '@/domains/map/models/persisted'

const samplePin: PersistedPin = {
  id: 'pin-sensoji',
  trip_id: 'japan-2026',
  source: 'poi',
  day_id: null,
  sort_order: 2,
  location: {
    name: 'Senso-ji',
    address: '2 Chome-3-1 Asakusa, Taito City, Tokyo',
    lat: 35.7148,
    lng: 139.7967,
    place_id: 'sensoji-poi',
  },
  poi_data: {
    fsq_id: '4b0a1234',
    name: 'Senso-ji',
    categories: [
      { id: 100, name: 'Temple', icon_url: 'https://example.com/temple.png' },
    ],
    rating: 8.9,
    fetched_at: '2026-04-01T10:00:00.000Z',
  },
  created_at: '2026-04-01T00:00:00.000Z',
  updated_at: '2026-04-01T00:00:00.000Z',
}

const sampleRow: SqliteAdapterRow = {
  id: 'pin-sensoji',
  trip_id: 'japan-2026',
  source: 'poi',
  day_id: null,
  sort_order: 2,
  lat: 35.7148,
  lng: 139.7967,
  name: 'Senso-ji',
  address: '2 Chome-3-1 Asakusa, Taito City, Tokyo',
  place_id: 'sensoji-poi',
  poi_data:
    '{"fsq_id":"4b0a1234","name":"Senso-ji","categories":[{"id":100,"name":"Temple","icon_url":"https://example.com/temple.png"}],"rating":8.9,"fetched_at":"2026-04-01T10:00:00.000Z"}',
  created_at: '2026-04-01T00:00:00.000Z',
  updated_at: '2026-04-01T00:00:00.000Z',
}

describe('PinRepository', () => {
  let adapter: ISqliteAdapter
  let repo: PinRepository

  beforeEach(() => {
    adapter = makeMockAdapter()
    repo = new PinRepository(adapter)
  })

  it('has tableName "pins"', () => {
    expect(repo.tableName).toBe('pins')
  })

  describe('toRow()', () => {
    it('flattens location columns and stringifies poi_data', () => {
      const row = repo.toRow(samplePin)

      expect(row.lat).toBe(35.7148)
      expect(row.lng).toBe(139.7967)
      expect(row.name).toBe('Senso-ji')
      expect(row.poi_data).toContain('"fsq_id":"4b0a1234"')
    })
  })

  describe('fromRow()', () => {
    it('rehydrates location and poi_data', () => {
      const entity = repo.fromRow(sampleRow)

      expect(entity.location).toEqual(samplePin.location)
      expect(entity.poi_data).toEqual(samplePin.poi_data)
    })

    it('drops malformed poi_data payloads', () => {
      const entity = repo.fromRow({ ...sampleRow, poi_data: '{bad json' })
      expect(entity.poi_data).toBeNull()
    })

    it('returns null for poi_data that parses but fails shape validation', () => {
      // Missing required fields: fsq_id, name, categories, fetched_at
      const missingFields = repo.fromRow({
        ...sampleRow,
        poi_data: '{"foo":"bar"}',
      })
      expect(missingFields.poi_data).toBeNull()
    })

    it('returns null when poi_data categories is not an array', () => {
      const badCategories = repo.fromRow({
        ...sampleRow,
        poi_data: JSON.stringify({
          fsq_id: '4b0a1234',
          name: 'Senso-ji',
          categories: 'not-an-array',
          fetched_at: '2026-04-01T10:00:00.000Z',
        }),
      })
      expect(badCategories.poi_data).toBeNull()
    })

    it('returns null for empty poi_data string', () => {
      const entity = repo.fromRow({ ...sampleRow, poi_data: '' })
      expect(entity.poi_data).toBeNull()
    })

    it('throws when id field is missing', () => {
      const rowWithoutId = { ...sampleRow } as Record<string, unknown>
      delete rowWithoutId['id']
      expect(() => repo.fromRow(rowWithoutId as SqliteAdapterRow)).toThrow(
        "Invalid pin row: missing or malformed 'id' field",
      )
    })

    it('throws when trip_id field is missing', () => {
      const rowWithoutTripId = { ...sampleRow } as Record<string, unknown>
      delete rowWithoutTripId['trip_id']
      expect(() => repo.fromRow(rowWithoutTripId as SqliteAdapterRow)).toThrow(
        "Invalid pin row: missing or malformed 'trip_id' field",
      )
    })

    it('throws when lat field is not a number', () => {
      expect(() => repo.fromRow({ ...sampleRow, lat: 'not-a-number' })).toThrow(
        "Invalid pin row: missing or malformed 'lat' field",
      )
    })

    it('throws when lng field is not a number', () => {
      expect(() => repo.fromRow({ ...sampleRow, lng: null })).toThrow(
        "Invalid pin row: missing or malformed 'lng' field",
      )
    })

    it('throws when created_at field is missing', () => {
      expect(() => repo.fromRow({ ...sampleRow, created_at: 42 })).toThrow(
        "Invalid pin row: missing or malformed 'created_at' field",
      )
    })
  })

  describe('findByTripId()', () => {
    it('queries by trip_id', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([sampleRow])
      const result = await repo.findByTripId('japan-2026')

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/WHERE trip_id = \?/)
      expect(sql).toMatch(/ORDER BY COALESCE\(sort_order/)
      expect(params).toEqual(['japan-2026'])
      expect(result).toHaveLength(1)
    })
  })

  describe('findByDayId()', () => {
    it('queries pins by day assignment', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([sampleRow])
      const result = await repo.findByDayId('day-1')

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/WHERE day_id = \?/)
      expect(params).toEqual(['day-1'])
      expect(result[0].id).toBe('pin-sensoji')
    })
  })

  describe('findUnassignedByTripId()', () => {
    it('queries only pins without a day assignment', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([sampleRow])
      await repo.findUnassignedByTripId('japan-2026')

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/day_id IS NULL/)
      expect(params).toEqual(['japan-2026'])
    })
  })

  describe('upsert()', () => {
    it('creates when the pin does not exist', async () => {
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([sampleRow])

      const result = await repo.upsert(samplePin)

      expect(vi.mocked(adapter.execute).mock.calls[1][0]).toMatch(
        /INSERT INTO pins/,
      )
      expect(result.id).toBe(samplePin.id)
    })

    it('updates when the pin already exists', async () => {
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([sampleRow])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([sampleRow])

      const result = await repo.upsert({
        ...samplePin,
        day_id: 'day-1',
      })

      expect(vi.mocked(adapter.execute).mock.calls[1][0]).toMatch(
        /UPDATE pins SET/,
      )
      expect(result.id).toBe(samplePin.id)
    })
  })

  describe('deleteByTripId()', () => {
    it('deletes all pins for a trip', async () => {
      await repo.deleteByTripId('japan-2026')

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/DELETE FROM pins WHERE trip_id = \?/)
      expect(params).toEqual(['japan-2026'])
    })
  })
})

describe('pinToRow / pinFromRow (standalone mappers)', () => {
  it('pinToRow produces the same output as repo.toRow', () => {
    const adapter = makeMockAdapter()
    const repo = new PinRepository(adapter)
    expect(pinToRow(samplePin)).toEqual(repo.toRow(samplePin))
  })

  it('pinFromRow produces the same output as repo.fromRow', () => {
    const adapter = makeMockAdapter()
    const repo = new PinRepository(adapter)
    expect(pinFromRow(sampleRow)).toEqual(repo.fromRow(sampleRow))
  })

  it('pinFromRow throws on a malformed row (missing id)', () => {
    const rowWithoutId = { ...sampleRow } as Record<string, unknown>
    delete rowWithoutId['id']
    expect(() => pinFromRow(rowWithoutId as SqliteAdapterRow)).toThrow(
      "Invalid pin row: missing or malformed 'id' field",
    )
  })
})
