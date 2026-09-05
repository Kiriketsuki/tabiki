import { computed, inject, reactive, ref, toValue, watch } from 'vue'
import type { ComputedRef, MaybeRefOrGetter } from 'vue'
import type { DraggableEvent } from 'vue-draggable-plus'
import { ItemRepository } from '@/domains/itinerary/repositories/ItemRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import {
  FIND_EXISTING_TRIP_KEY,
  DB_KEY,
} from '@/domains/trip-data/injection-keys'
import { sortItemsForList } from '@/domains/itinerary/composables/use-viewport-highlight'

interface UseItemDragOptions {
  days: MaybeRefOrGetter<readonly PersistedDay[]>
  itemsByDayId: MaybeRefOrGetter<ReadonlyMap<string, readonly PersistedItem[]>>
}

interface DragState {
  readonly itemsByDay: Record<string, PersistedItem[]>
  readonly isDragging: ComputedRef<boolean>
  readonly isSaving: ComputedRef<boolean>
  readonly error: ComputedRef<string | null>
  getDayItems(dayId: string): PersistedItem[]
  handleDragStart(): void
  handleDragEnd(): void
  handleDayReorder(dayId: string): Promise<void>
  handleDayAdd(
    dayId: string,
    event: DraggableEvent<PersistedItem>,
  ): Promise<void>
}

function toMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function readDayId(target: EventTarget | null): string | null {
  return target instanceof HTMLElement ? (target.dataset.dayId ?? null) : null
}

export function useItemDrag(options: UseItemDragOptions): DragState {
  const db = inject(DB_KEY, null)
  const findExistingTrip = inject(FIND_EXISTING_TRIP_KEY, null)
  const context = useTripContextStore()

  const isDragging = ref(false)
  const isSaving = ref(false)
  const error = ref<string | null>(null)
  const localItemsByDay = reactive<Record<string, PersistedItem[]>>({})

  function getDays(): readonly PersistedDay[] {
    return toValue(options.days)
  }

  function getItemsByDayId(): ReadonlyMap<string, readonly PersistedItem[]> {
    return toValue(options.itemsByDayId)
  }

  function syncFromSource(): void {
    const itemsByDayId = getItemsByDayId()
    const activeDayIds = new Set<string>()

    for (const day of getDays()) {
      activeDayIds.add(day.id)
      localItemsByDay[day.id] = sortItemsForList(itemsByDayId.get(day.id) ?? [])
    }

    for (const existingDayId of Object.keys(localItemsByDay)) {
      if (!activeDayIds.has(existingDayId)) {
        delete localItemsByDay[existingDayId]
      }
    }
  }

  watch(
    [() => getDays(), () => getItemsByDayId()],
    () => {
      if (isDragging.value || isSaving.value) return
      syncFromSource()
    },
    { immediate: true },
  )

  function getItemRepository(): ItemRepository {
    if (!db) throw new Error('Database not available')
    return new ItemRepository(db)
  }

  function getRefreshResolver(): (
    slug: string,
  ) => Promise<import('@/domains/trip/models/persisted').FullTrip | null> {
    if (findExistingTrip) return findExistingTrip
    if (!db) throw new Error('Database not available')
    const tripRepository = new TripRepository(db)
    return (slug) => tripRepository.findWithEverything(slug)
  }

  function getDayItems(dayId: string): PersistedItem[] {
    return localItemsByDay[dayId] ?? []
  }

  async function refreshContext(): Promise<void> {
    await context.refresh(getRefreshResolver())
  }

  async function rollbackFromSource(message: string): Promise<void> {
    error.value = message
    await refreshContext()
    syncFromSource()
  }

  async function handleDayReorder(dayId: string): Promise<void> {
    if (isSaving.value) return

    error.value = null
    isSaving.value = true

    try {
      await getItemRepository().reorder(
        dayId,
        getDayItems(dayId).map((item) => item.id),
      )
      await refreshContext()
    } catch (reason) {
      await rollbackFromSource(toMessage(reason, 'Failed to reorder items'))
    } finally {
      isSaving.value = false
    }
  }

  async function handleDayAdd(
    dayId: string,
    event: DraggableEvent<PersistedItem>,
  ): Promise<void> {
    if (isSaving.value) return

    error.value = null
    isSaving.value = true

    const sourceDayId = readDayId(event.from)
    const movedItemId = event.data?.id

    try {
      if (!movedItemId) {
        throw new Error('Moved item could not be resolved')
      }
      if (!sourceDayId) {
        throw new Error('Source day could not be resolved')
      }

      const repository = getItemRepository()

      // localItemsByDay already reflects the post-drag ordering
      // (vue-draggable-plus mutates the arrays before firing the event)
      const targetItems = getDayItems(dayId)
      const targetDayItemIds = targetItems.map((item) => item.id)
      const desiredIndex = targetDayItemIds.indexOf(movedItemId)
      const sortOrder = desiredIndex >= 0 ? desiredIndex : targetItems.length

      const sourceDayItemIds = getDayItems(sourceDayId)
        .filter((item) => item.id !== movedItemId)
        .map((item) => item.id)

      const movedItem =
        targetItems.find((item) => item.id === movedItemId) ?? event.data
      if (!movedItem) {
        throw new Error('Moved item data not available')
      }

      await repository.moveBetweenDays(
        { ...movedItem, day_id: dayId, sort_order: sortOrder },
        sourceDayId,
        sourceDayItemIds,
        targetDayItemIds,
      )
      await refreshContext()
    } catch (reason) {
      await rollbackFromSource(toMessage(reason, 'Failed to move item'))
    } finally {
      isSaving.value = false
    }
  }

  function handleDragStart(): void {
    isDragging.value = true
    error.value = null
  }

  function handleDragEnd(): void {
    isDragging.value = false
  }

  return {
    itemsByDay: localItemsByDay,
    isDragging: computed(() => isDragging.value),
    isSaving: computed(() => isSaving.value),
    error: computed(() => error.value),
    getDayItems,
    handleDragStart,
    handleDragEnd,
    handleDayReorder,
    handleDayAdd,
  }
}
