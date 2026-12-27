import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createApp } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import {
  DB_KEY,
  FIND_EXISTING_TRIP_KEY,
} from '@/domains/trip-data/injection-keys'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { useItemCrud } from '../use-item-crud'
import type { ItemPayload } from '../useItemForm'

// ── Mocks ───────────────────────────────────────────────────────────────────

const mockCreate = vi.fn()
const mockUpdate = vi.fn()
const mockDelete = vi.fn()
const mockFindById = vi.fn()
const mockFindByDayId = vi.fn()
const mockReorder = vi.fn()
const mockMoveBetweenDays = vi.fn()

vi.mock('@/domains/itinerary/repositories/ItemRepository', () => ({
  ItemRepository: vi.fn().mockImplementation(() => ({
    create: mockCreate,
    update: mockUpdate,
    delete: mockDelete,
    findById: mockFindById,
    findByDayId: mockFindByDayId,
    reorder: mockReorder,
    moveBetweenDays: mockMoveBetweenDays,
  })),
}))

const mockFindWithEverything = vi.fn()

vi.mock('@/domains/trip/repositories/TripRepository', () => ({
  TripRepository: vi.fn().mockImplementation(() => ({
    findWithEverything: mockFindWithEverything,
  })),
}))

const mockRefresh = vi.fn()

vi.mock('@/domains/trip/stores/trip-context-store', () => ({
  useTripContextStore: () => ({
    refresh: mockRefresh,
    trip: null,
  }),
}))

vi.mock('@/lib/trkip-format/ids/generate-id', () => ({
  generateItemId: vi.fn(() => 'visit-museum-ab12'),
}))

// ── Test helpers ─────────────────────────────────────────────────────────────

function withProvide(provides: Array<[symbol, unknown]>, setup: () => unknown) {
  let result: unknown
  const pinia = createPinia()
  setActivePinia(pinia)
  const app = createApp({
    setup() {
      result = setup()
      return () => null
    },
  })
  app.use(pinia)
  for (const [key, value] of provides) {
    app.provide(key, value)
  }
  const root = document.createElement('div')
  app.mount(root)
  return result as ReturnType<typeof import('../use-item-crud').useItemCrud>
}

const mockDb = {} as ISqliteAdapter

const basePayload: ItemPayload = {
  day_id: 'day-001',
  type: 'activity',
  name: 'Visit Museum',
}

const persistedItem: PersistedItem = {
  id: 'visit-museum-ab12',
  day_id: 'day-001',
  type: 'activity',
  name: 'Visit Museum',
  sort_order: 2,
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('useItemCrud', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRefresh.mockResolvedValue(undefined)
    mockFindById.mockResolvedValue(persistedItem)
    mockFindByDayId.mockResolvedValue([])
  })

  function mountCrud(findExistingTrip?: unknown) {
    const provides: Array<[symbol, unknown]> = [[DB_KEY as symbol, mockDb]]
    if (findExistingTrip !== undefined) {
      provides.push([FIND_EXISTING_TRIP_KEY as symbol, findExistingTrip])
    }
    return withProvide(provides, () => useItemCrud())
  }

  describe('createItem', () => {
    it('generates id and appends as sort_order, calls repo.create, calls refresh', async () => {
      mockCreate.mockResolvedValue(persistedItem)
      const crud = mountCrud()

      const result = await crud.createItem(basePayload, 2)

      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'visit-museum-ab12',
          sort_order: 2,
          day_id: 'day-001',
          name: 'Visit Museum',
        }),
      )
      expect(mockRefresh).toHaveBeenCalledOnce()
      expect(result).toEqual(persistedItem)
    })

    it('does not mutate the payload object', async () => {
      mockCreate.mockResolvedValue(persistedItem)
      const crud = mountCrud()
      const originalPayload = { ...basePayload }

      await crud.createItem(basePayload, 0)

      expect(basePayload).toEqual(originalPayload)
      expect(
        (basePayload as unknown as Record<string, unknown>)['id'],
      ).toBeUndefined()
    })

    it('uses FIND_EXISTING_TRIP_KEY directly when injected', async () => {
      mockCreate.mockResolvedValue(persistedItem)
      const mockFind = vi.fn().mockResolvedValue(null)
      const crud = mountCrud(mockFind)

      await crud.createItem(basePayload, 0)

      expect(mockRefresh).toHaveBeenCalledWith(mockFind)
    })

    it('falls back to TripRepository when FIND_EXISTING_TRIP_KEY is not injected', async () => {
      mockCreate.mockResolvedValue(persistedItem)
      const crud = mountCrud()

      await crud.createItem(basePayload, 0)

      expect(mockRefresh).toHaveBeenCalledWith(expect.any(Function))
    })
  })

  describe('updateItem', () => {
    it('calls repo.update with the full item and calls refresh', async () => {
      mockUpdate.mockResolvedValue(persistedItem)
      const crud = mountCrud()

      const result = await crud.updateItem(persistedItem)

      expect(mockUpdate).toHaveBeenCalledWith(persistedItem)
      expect(mockRefresh).toHaveBeenCalledOnce()
      expect(result).toEqual(persistedItem)
    })

    it('reorders both days when updating an item across days', async () => {
      const existingItem = {
        ...persistedItem,
        day_id: 'day-001',
        sort_order: 2,
      }
      const movedItem = { ...persistedItem, day_id: 'day-002', sort_order: 1 }

      mockFindById.mockResolvedValue(existingItem)
      mockFindByDayId.mockImplementation((dayId: string) => {
        if (dayId === 'day-001') {
          return [
            { id: 'item-a', day_id: 'day-001' },
            existingItem,
            { id: 'item-b', day_id: 'day-001' },
          ]
        }
        if (dayId === 'day-002') {
          return [
            { id: 'target-a', day_id: 'day-002' },
            { id: 'target-b', day_id: 'day-002' },
          ]
        }
        return []
      })
      mockMoveBetweenDays.mockResolvedValue(movedItem)
      const crud = mountCrud()

      const result = await crud.updateItem(movedItem)

      expect(mockMoveBetweenDays).toHaveBeenCalledWith(
        { ...movedItem, sort_order: 1 },
        'day-001',
        ['item-a', 'item-b'],
        ['target-a', movedItem.id, 'target-b'],
      )
      expect(mockRefresh).toHaveBeenCalledOnce()
      expect(result).toEqual(movedItem)
    })
  })

  describe('deleteItem', () => {
    it('calls repo.delete with the id and calls refresh', async () => {
      mockDelete.mockResolvedValue(undefined)
      const crud = mountCrud()

      await crud.deleteItem('visit-museum-ab12')

      expect(mockDelete).toHaveBeenCalledWith('visit-museum-ab12')
      expect(mockRefresh).toHaveBeenCalledOnce()
    })
  })

  describe('loading state', () => {
    it('is false initially', () => {
      const crud = mountCrud()
      expect(crud.loading.value).toBe(false)
    })

    it('is true during createItem and false after', async () => {
      let loadingDuring = false
      mockCreate.mockImplementation(() => {
        loadingDuring = crud.loading.value
        return persistedItem
      })
      const crud = mountCrud()

      await crud.createItem(basePayload, 0)

      expect(loadingDuring).toBe(true)
      expect(crud.loading.value).toBe(false)
    })

    it('is false after deleteItem even when refresh resolves', async () => {
      mockDelete.mockResolvedValue(undefined)
      const crud = mountCrud()

      await crud.deleteItem('visit-museum-ab12')

      expect(crud.loading.value).toBe(false)
    })
  })

  describe('error state', () => {
    it('is null initially', () => {
      const crud = mountCrud()
      expect(crud.error.value).toBeNull()
    })

    it('is set when createItem throws', async () => {
      mockCreate.mockRejectedValue(new Error('DB error'))
      const crud = mountCrud()

      await expect(crud.createItem(basePayload, 0)).rejects.toThrow('DB error')
      expect(crud.error.value).toBe(
        'Tabiki could not save the stop. Try again.',
      )
    })

    it('is set when updateItem throws', async () => {
      mockUpdate.mockRejectedValue(new Error('update failed'))
      const crud = mountCrud()

      await expect(crud.updateItem(persistedItem)).rejects.toThrow(
        'update failed',
      )
      expect(crud.error.value).toBe(
        'Tabiki could not save the stop. Try again.',
      )
    })

    it('is set when deleteItem throws', async () => {
      mockDelete.mockRejectedValue(new Error('delete failed'))
      const crud = mountCrud()

      await expect(crud.deleteItem('some-id')).rejects.toThrow('delete failed')
      expect(crud.error.value).toBe(
        'Tabiki could not delete the stop. Try again.',
      )
    })

    it('is cleared on the next successful operation', async () => {
      mockCreate.mockRejectedValueOnce(new Error('first fail'))
      mockCreate.mockResolvedValue(persistedItem)
      const crud = mountCrud()

      await expect(crud.createItem(basePayload, 0)).rejects.toThrow()
      expect(crud.error.value).toBe(
        'Tabiki could not save the stop. Try again.',
      )

      await crud.createItem(basePayload, 0)
      expect(crud.error.value).toBeNull()
    })

    it('handles non-Error throws with a fallback message', async () => {
      mockDelete.mockRejectedValue('string error')
      const crud = mountCrud()

      await expect(crud.deleteItem('id')).rejects.toThrow()
      expect(crud.error.value).toBe(
        'Tabiki could not delete the stop. Try again.',
      )
    })
  })
})
