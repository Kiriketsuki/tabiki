import { describe, it, expect, vi, beforeEach } from 'vitest'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { ItemRepository } from '@/domains/itinerary/repositories/ItemRepository'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { MAX_EXTRA_FIELDS_BYTES } from '@/shared/db/extraFields'
import { ExtraFieldsError } from '@/shared/db/errors'

const sampleItem: PersistedItem = {
  id: 'visit-temple-a3b9',
  day_id: 'day-abc123',
  type: 'activity',
  name: 'Visit Temple',
  time_start: '09:00',
  time_end: '11:00',
  duration: 120,
  category: 'sightseeing',
  booked: true,
  sort_order: 0,
  location: {
    name: 'Senso-ji',
    address: 'Asakusa',
    lat: 35.7148,
    lng: 139.7967,
    place_id: 'place123',
  },
  cost: {
    amount: 0,
    currency: 'JPY',
  },
}

const sampleRow: SqliteAdapterRow = {
  id: 'visit-temple-a3b9',
  day_id: 'day-abc123',
  type: 'activity',
  name: 'Visit Temple',
  time_start: '09:00',
  time_end: '11:00',
  duration: 120,
  category: 'sightseeing',
  booked: 1,
  sort_order: 0,
  location_name: 'Senso-ji',
  location_address: 'Asakusa',
  location_lat: 35.7148,
  location_lng: 139.7967,
  location_place_id: 'place123',
  cost_amount: 0,
  cost_currency: 'JPY',
  extra_fields: null,
}

describe('ItemRepository', () => {
  let adapter: ISqliteAdapter
  let repo: ItemRepository

  beforeEach(() => {
    adapter = makeMockAdapter()
    repo = new ItemRepository(adapter)
  })

  it('has tableName "items"', () => {
    expect(repo.tableName).toBe('items')
  })

  describe('toRow()', () => {
    it('flattens location to prefixed columns', () => {
      const row = repo.toRow(sampleItem)
      expect(row.location_name).toBe('Senso-ji')
      expect(row.location_address).toBe('Asakusa')
      expect(row.location_lat).toBe(35.7148)
      expect(row.location_lng).toBe(139.7967)
      expect(row.location_place_id).toBe('place123')
    })

    it('flattens cost to prefixed columns', () => {
      const row = repo.toRow(sampleItem)
      expect(row.cost_amount).toBe(0)
      expect(row.cost_currency).toBe('JPY')
    })

    it('converts booked boolean to 0/1', () => {
      const row = repo.toRow(sampleItem)
      expect(row.booked).toBe(1)

      const unbookedItem = { ...sampleItem, booked: false }
      expect(repo.toRow(unbookedItem).booked).toBe(0)
    })

    it('sets location columns to null when location is undefined', () => {
      const item = { ...sampleItem, location: undefined }
      const row = repo.toRow(item)
      expect(row.location_name).toBeNull()
      expect(row.location_lat).toBeNull()
    })

    it('sets cost columns to null when cost is undefined', () => {
      const item = { ...sampleItem, cost: undefined }
      const row = repo.toRow(item)
      expect(row.cost_amount).toBeNull()
      expect(row.cost_currency).toBeNull()
    })

    it('serializes extra_fields (excluding location and cost)', () => {
      const item = { ...sampleItem, notes: 'great view' }
      const row = repo.toRow(item)
      expect(JSON.parse(row.extra_fields as string)).toEqual({
        notes: 'great view',
      })
    })

    it('throws ExtraFieldsError on oversized extras', () => {
      const item = { ...sampleItem, huge: 'x'.repeat(MAX_EXTRA_FIELDS_BYTES) }
      expect(() => repo.toRow(item)).toThrow(ExtraFieldsError)
    })
  })

  describe('fromRow()', () => {
    it('reconstructs location from prefixed columns', () => {
      const entity = repo.fromRow(sampleRow)
      expect(entity.location).toEqual({
        name: 'Senso-ji',
        address: 'Asakusa',
        lat: 35.7148,
        lng: 139.7967,
        place_id: 'place123',
      })
    })

    it('reconstructs cost from prefixed columns', () => {
      const entity = repo.fromRow(sampleRow)
      expect(entity.cost).toEqual({ amount: 0, currency: 'JPY' })
    })

    it('converts booked 1/0 back to boolean', () => {
      const entity = repo.fromRow(sampleRow)
      expect(entity.booked).toBe(true)

      const unbookedRow = { ...sampleRow, booked: 0 }
      expect(repo.fromRow(unbookedRow).booked).toBe(false)
    })

    it('returns undefined location when all location columns are null', () => {
      const row = {
        ...sampleRow,
        location_name: null,
        location_address: null,
        location_lat: null,
        location_lng: null,
        location_place_id: null,
      }
      expect(repo.fromRow(row).location).toBeUndefined()
    })

    it('returns undefined cost when cost_amount is null', () => {
      const row = { ...sampleRow, cost_amount: null, cost_currency: null }
      expect(repo.fromRow(row).cost).toBeUndefined()
    })

    it('returns undefined booked when null', () => {
      const row = { ...sampleRow, booked: null }
      expect(repo.fromRow(row).booked).toBeUndefined()
    })

    it('returns a new object', () => {
      const entity = repo.fromRow(sampleRow)
      expect(entity).not.toBe(sampleRow)
    })
  })

  describe('findByDayId()', () => {
    it('returns items ordered by sort_order', async () => {
      vi.mocked(adapter.execute).mockResolvedValueOnce([
        sampleRow,
        { ...sampleRow, id: 'lunch-b2c4', name: 'Lunch', sort_order: 1 },
      ])

      const result = await repo.findByDayId('day-abc123')
      expect(result).toHaveLength(2)

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/WHERE day_id = \?/)
      expect(sql).toMatch(/ORDER BY sort_order/)
      expect(params).toEqual(['day-abc123'])
    })
  })

  describe('reorder()', () => {
    it('updates sort_order for each item in a batch', async () => {
      await repo.reorder('day-abc123', ['i3', 'i1', 'i2'])

      expect(adapter.executeBatch).toHaveBeenCalledOnce()
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      expect(statements).toHaveLength(3)

      expect(statements[0].sql).toMatch(/UPDATE items SET sort_order = \?/)
      expect(statements[0].sql).toMatch(/WHERE id = \? AND day_id = \?/)
      expect(statements[0].params).toEqual([0, 'i3', 'day-abc123'])
      expect(statements[1].params).toEqual([1, 'i1', 'day-abc123'])
      expect(statements[2].params).toEqual([2, 'i2', 'day-abc123'])
    })
  })

  describe('moveToDay()', () => {
    it('updates the day_id of an item', async () => {
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([]) // UPDATE
        .mockResolvedValueOnce([{ ...sampleRow, day_id: 'day-def456' }]) // findById re-read

      const result = await repo.moveToDay('visit-temple-a3b9', 'day-def456')

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/UPDATE items SET day_id = \?/)
      expect(params).toEqual(['day-def456', 'visit-temple-a3b9'])
      expect(result.day_id).toBe('day-def456')
    })
  })

  describe('updateLocation()', () => {
    it('updates location columns and re-reads the item', async () => {
      vi.mocked(adapter.execute)
        .mockResolvedValueOnce([]) // UPDATE
        .mockResolvedValueOnce([
          {
            ...sampleRow,
            location_name: 'Tokyo Station',
            location_address: '1 Chome Marunouchi, Chiyoda City, Tokyo',
            location_lat: 35.6812,
            location_lng: 139.7671,
            location_place_id: 'tokyo-station',
          },
        ]) // findById re-read

      const result = await repo.updateLocation('visit-temple-a3b9', {
        name: 'Tokyo Station',
        address: '1 Chome Marunouchi, Chiyoda City, Tokyo',
        lat: 35.6812,
        lng: 139.7671,
        place_id: 'tokyo-station',
      })

      const [sql, params] = vi.mocked(adapter.execute).mock.calls[0]
      expect(sql).toMatch(/UPDATE items SET location_name = \?/)
      expect(sql).toMatch(/location_place_id = \? WHERE id = \?/)
      expect(params).toEqual([
        'Tokyo Station',
        '1 Chome Marunouchi, Chiyoda City, Tokyo',
        35.6812,
        139.7671,
        'tokyo-station',
        'visit-temple-a3b9',
      ])
      expect(result.location).toEqual({
        name: 'Tokyo Station',
        address: '1 Chome Marunouchi, Chiyoda City, Tokyo',
        lat: 35.6812,
        lng: 139.7671,
        place_id: 'tokyo-station',
      })
    })
  })
})
