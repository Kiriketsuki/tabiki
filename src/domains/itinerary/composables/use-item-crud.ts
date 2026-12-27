import { storageAdvice } from '@/shared/db/storage-full'
import { logger } from '@/shared/logger'
import { ref, inject } from 'vue'
import type { Ref } from 'vue'
import { ItemRepository } from '@/domains/itinerary/repositories/ItemRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { generateItemId } from '@/lib/trkip-format/ids/generate-id'
import {
  DB_KEY,
  FIND_EXISTING_TRIP_KEY,
} from '@/domains/trip-data/injection-keys'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { ItemPayload } from './useItemForm'

/** The ID of a saved stop and the fields to change. Undefined empties a field. */
export type ItemChange = Partial<PersistedItem> & Pick<PersistedItem, 'id'>

export interface UseItemCrud {
  createItem(payload: ItemPayload, dayItemCount: number): Promise<PersistedItem>
  updateItem(change: ItemChange): Promise<PersistedItem>
  deleteItem(id: string): Promise<void>
  loading: Ref<boolean>
  error: Ref<string | null>
}

export function useItemCrud(): UseItemCrud {
  const loading = ref(false)
  const error = ref<string | null>(null)

  const db = inject(DB_KEY)
  const findExistingTrip = inject(FIND_EXISTING_TRIP_KEY)

  const context = useTripContextStore()

  function getRefresh(): (
    slug: string,
  ) => Promise<import('@/domains/trip/models/persisted').FullTrip | null> {
    if (findExistingTrip) return findExistingTrip
    if (!db) throw new Error('Database not available')
    const tripRepo = new TripRepository(db)
    return (slug) => tripRepo.findWithEverything(slug)
  }

  function getItemRepo(): ItemRepository {
    if (!db) throw new Error('Database not available')
    return new ItemRepository(db)
  }

  async function createItem(
    payload: ItemPayload,
    dayItemCount: number,
  ): Promise<PersistedItem> {
    loading.value = true
    error.value = null
    try {
      const name = payload.name
      const entity: PersistedItem = {
        ...payload,
        id: generateItemId(name),
        sort_order: dayItemCount,
      }
      const created = await getItemRepo().create(entity)
      await context.refresh(getRefresh())
      return created
    } catch (e: unknown) {
      error.value =
        storageAdvice(e) ?? 'Tabiki could not save the stop. Try again.'
      logger.error('[stop] create failed', e)
      throw e
    } finally {
      loading.value = false
    }
  }

  async function updateItem(change: ItemChange): Promise<PersistedItem> {
    loading.value = true
    error.value = null
    try {
      const itemRepo = getItemRepo()
      const existing = await itemRepo.findById(change.id)
      if (!existing) throw new Error(`The stop "${change.id}" is gone.`)
      // The saved stop is the base, so each field that the change does not name
      // stays.
      const item = Object.fromEntries(
        Object.entries({ ...existing, ...change }).filter(
          ([, value]) => value !== undefined,
        ),
      ) as unknown as PersistedItem

      let updated: PersistedItem
      if (existing.day_id !== item.day_id) {
        const sourceItems = await itemRepo.findByDayId(existing.day_id)
        const targetItems = await itemRepo.findByDayId(item.day_id)
        const desiredIndex = Math.min(
          Math.max(item.sort_order, 0),
          targetItems.filter((candidate) => candidate.id !== item.id).length,
        )

        const sourceDayItemIds = sourceItems
          .filter((candidate) => candidate.id !== item.id)
          .map((candidate) => candidate.id)

        const targetIds = targetItems
          .filter((candidate) => candidate.id !== item.id)
          .map((candidate) => candidate.id)
        targetIds.splice(desiredIndex, 0, item.id)

        updated = await itemRepo.moveBetweenDays(
          { ...item, sort_order: desiredIndex },
          existing.day_id,
          sourceDayItemIds,
          targetIds,
        )
      } else {
        updated = await itemRepo.update(item)
      }

      await context.refresh(getRefresh())
      return updated
    } catch (e: unknown) {
      error.value =
        storageAdvice(e) ?? 'Tabiki could not save the stop. Try again.'
      logger.error('[stop] update failed', e)
      throw e
    } finally {
      loading.value = false
    }
  }

  async function deleteItem(id: string): Promise<void> {
    loading.value = true
    error.value = null
    try {
      await getItemRepo().delete(id)
      await context.refresh(getRefresh())
    } catch (e: unknown) {
      error.value =
        storageAdvice(e) ?? 'Tabiki could not delete the stop. Try again.'
      logger.error('[stop] delete failed', e)
      throw e
    } finally {
      loading.value = false
    }
  }

  return { createItem, updateItem, deleteItem, loading, error }
}
