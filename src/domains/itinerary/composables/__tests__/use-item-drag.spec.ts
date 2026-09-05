import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, createApp, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { FullTrip, PersistedDay } from '@/domains/trip/models/persisted'
import {
  DB_KEY,
  FIND_EXISTING_TRIP_KEY,
} from '@/domains/trip-data/injection-keys'
import { useItemDrag } from '@/domains/itinerary/composables/use-item-drag'

const mockReorder = vi.fn()
const mockMoveToDay = vi.fn()
const mockMoveBetweenDays = vi.fn()
const mockRefresh = vi.fn()

vi.mock('@/domains/itinerary/repositories/ItemRepository', () => ({
  ItemRepository: vi.fn().mockImplementation(() => ({
    reorder: mockReorder,
    moveToDay: mockMoveToDay,
    moveBetweenDays: mockMoveBetweenDays,
  })),
}))

const mockFindWithEverything = vi.fn()

vi.mock('@/domains/trip/repositories/TripRepository', () => ({
  TripRepository: vi.fn().mockImplementation(() => ({
    findWithEverything: mockFindWithEverything,
  })),
}))

vi.mock('@/domains/trip/stores/trip-context-store', () => ({
  useTripContextStore: () => ({
    refresh: mockRefresh,
  }),
}))

function makeItemsByDay(
  items: readonly PersistedItem[],
): ReadonlyMap<string, readonly PersistedItem[]> {
  const next = new Map<string, PersistedItem[]>()

  for (const item of items) {
    const dayItems = next.get(item.day_id)
    if (dayItems) {
      dayItems.push(item)
    } else {
      next.set(item.day_id, [item])
    }
  }

  return next
}

const days: readonly PersistedDay[] = [
  {
    id: 'day-1',
    trip_id: 'trip-1',
    format_version: '1.0',
    date: '2026-04-01',
    day_number: 1,
    body: '',
  },
  {
    id: 'day-2',
    trip_id: 'trip-1',
    format_version: '1.0',
    date: '2026-04-02',
    day_number: 2,
    body: '',
  },
]

const items: readonly PersistedItem[] = [
  {
    id: 'item-a',
    day_id: 'day-1',
    type: 'activity',
    name: 'Alpha',
    time_start: '09:00',
    sort_order: 0,
  },
  {
    id: 'item-b',
    day_id: 'day-1',
    type: 'meal',
    name: 'Bravo',
    time_start: '12:00',
    sort_order: 1,
  },
  {
    id: 'item-c',
    day_id: 'day-2',
    type: 'activity',
    name: 'Charlie',
    time_start: '10:00',
    sort_order: 0,
  },
]

function mountDrag(
  findExistingTrip?: (slug: string) => Promise<FullTrip | null>,
) {
  const mounted = mountDragWithRefs(findExistingTrip)
  return mounted.drag
}

function mountDragWithRefs(
  findExistingTrip?: (slug: string) => Promise<FullTrip | null>,
) {
  let result: ReturnType<typeof useItemDrag> | undefined

  const pinia = createPinia()
  setActivePinia(pinia)

  const daysRef = ref(days)
  const itemsByDayIdRef = ref(makeItemsByDay(items))

  const app = createApp({
    setup() {
      result = useItemDrag({
        days: computed(() => daysRef.value),
        itemsByDayId: computed(() => itemsByDayIdRef.value),
      })
      return () => null
    },
  })

  app.use(pinia)
  app.provide(DB_KEY, {} as never)

  if (findExistingTrip !== undefined) {
    app.provide(FIND_EXISTING_TRIP_KEY, findExistingTrip)
  }

  app.mount(document.createElement('div'))

  if (!result) throw new Error('Composable failed to mount')
  return { drag: result, daysRef, itemsByDayIdRef }
}

describe('useItemDrag', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRefresh.mockResolvedValue(undefined)
    mockReorder.mockResolvedValue(undefined)
    mockMoveToDay.mockResolvedValue(undefined)
    mockMoveBetweenDays.mockResolvedValue({
      id: 'item-b',
      day_id: 'day-2',
      type: 'meal',
      name: 'Bravo',
      time_start: '12:00',
      sort_order: 0,
    })
    mockFindWithEverything.mockResolvedValue(null)
    setActivePinia(createPinia())
  })

  it('persists an in-day reorder and refreshes the trip context', async () => {
    const drag = mountDrag()
    const dayOneItems = drag.getDayItems('day-1')

    dayOneItems.splice(0, dayOneItems.length, dayOneItems[1], dayOneItems[0])

    await drag.handleDayReorder('day-1')

    expect(mockReorder).toHaveBeenCalledWith('day-1', ['item-b', 'item-a'])
    expect(mockRefresh).toHaveBeenCalledOnce()
  })

  it('moves an item across days, compacts the source order, and reorders the destination', async () => {
    const drag = mountDrag()
    const sourceItems = drag.getDayItems('day-1')
    const destinationItems = drag.getDayItems('day-2')
    const movedItem = sourceItems.splice(1, 1)[0]
    const sourceContainer = document.createElement('div')
    sourceContainer.dataset.dayId = 'day-1'

    destinationItems.splice(0, 0, movedItem)

    await drag.handleDayAdd('day-2', {
      from: sourceContainer,
      data: movedItem,
    } as never)

    expect(mockMoveBetweenDays).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'item-b', day_id: 'day-2', sort_order: 0 }),
      'day-1',
      ['item-a'],
      ['item-b', 'item-c'],
    )
    expect(mockMoveToDay).not.toHaveBeenCalled()
    expect(mockRefresh).toHaveBeenCalledOnce()
  })

  it('rolls back local drag state and exposes an error when a cross-day move fails', async () => {
    mockMoveBetweenDays.mockRejectedValueOnce(new Error('move failed'))

    const drag = mountDrag()
    const sourceItems = drag.getDayItems('day-1')
    const destinationItems = drag.getDayItems('day-2')
    const movedItem = sourceItems.splice(1, 1)[0]
    const sourceContainer = document.createElement('div')
    sourceContainer.dataset.dayId = 'day-1'

    destinationItems.splice(0, 0, movedItem)

    await drag.handleDayAdd('day-2', {
      from: sourceContainer,
      data: movedItem,
    } as never)

    expect(drag.error.value).toBe('move failed')
    expect(drag.getDayItems('day-1').map((item) => item.id)).toEqual([
      'item-a',
      'item-b',
    ])
    expect(drag.getDayItems('day-2').map((item) => item.id)).toEqual(['item-c'])
    expect(mockRefresh).toHaveBeenCalledOnce()
  })

  it('uses the injected trip finder when available', async () => {
    const injectedFind = vi.fn().mockResolvedValue(null)
    const drag = mountDrag(injectedFind)

    await drag.handleDayReorder('day-1')

    expect(mockRefresh).toHaveBeenCalledWith(injectedFind)
  })

  it('does not overwrite local drag state when source changes mid-drag', async () => {
    const { drag, itemsByDayIdRef } = mountDragWithRefs()

    const originalOrder = drag.getDayItems('day-1').map((item) => item.id)
    expect(originalOrder).toEqual(['item-a', 'item-b'])

    drag.handleDragStart()

    const reorderedItems: PersistedItem[] = [
      {
        id: 'item-b',
        day_id: 'day-1',
        type: 'meal',
        name: 'Bravo',
        time_start: '12:00',
        sort_order: 0,
      },
      {
        id: 'item-a',
        day_id: 'day-1',
        type: 'activity',
        name: 'Alpha',
        time_start: '09:00',
        sort_order: 1,
      },
    ]
    itemsByDayIdRef.value = new Map([
      ['day-1', reorderedItems],
      ['day-2', items.filter((i) => i.day_id === 'day-2')],
    ])

    await vi.dynamicImportSettled()

    expect(drag.getDayItems('day-1').map((item) => item.id)).toEqual([
      'item-a',
      'item-b',
    ])
  })
})
