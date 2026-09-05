import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import {
  dayEndMs,
  dayStartMs,
  useTripViewportStore,
} from '@/domains/itinerary/stores/trip-viewport-store'
import {
  sortItemsForList,
  useViewportHighlight,
} from '@/domains/itinerary/composables/use-viewport-highlight'

const STORAGE_KEY = 'trkip:preferences'

const storageMap = new Map<string, string>()
const mockLocalStorage = {
  getItem: vi.fn((key: string) => storageMap.get(key) ?? null),
  setItem: vi.fn((key: string, value: string) => storageMap.set(key, value)),
}

Object.defineProperty(window, 'localStorage', { value: mockLocalStorage })

function makeFullTrip(): FullTrip {
  return {
    trip: {
      id: 'japan-2026',
      slug: 'japan-2026',
      format_version: '1.0',
      name: 'Japan 2026',
      start_date: '2026-04-01',
      end_date: '2026-04-03',
      home_currency: 'JPY',
      status: 'planning',
      body: '',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    },
    destinations: [],
    days: [
      {
        id: 'day-1',
        trip_id: 'japan-2026',
        format_version: '1.0',
        date: '2026-04-01',
        day_number: 1,
        body: '',
      },
      {
        id: 'day-2',
        trip_id: 'japan-2026',
        format_version: '1.0',
        date: '2026-04-02',
        day_number: 2,
        body: '',
      },
      {
        id: 'day-3',
        trip_id: 'japan-2026',
        format_version: '1.0',
        date: '2026-04-03',
        day_number: 3,
        body: '',
      },
    ],
    items: [
      {
        id: 'a',
        day_id: 'day-1',
        type: 'activity',
        name: 'Morning',
        time_start: '09:00',
        sort_order: 1,
      },
      {
        id: 'b',
        day_id: 'day-1',
        type: 'meal',
        name: 'Breakfast',
        time_start: '08:00',
        sort_order: 0,
      },
      {
        id: 'c',
        day_id: 'day-1',
        type: 'rest',
        name: 'Free time',
        sort_order: 2,
      },
    ],
    tags: [],
  }
}

async function setup() {
  const context = useTripContextStore()
  await context.loadTrip(
    'japan-2026',
    vi.fn().mockResolvedValue(makeFullTrip()),
  )
  const viewport = useTripViewportStore()
  return { context, viewport }
}

describe('useViewportHighlight', () => {
  beforeEach(() => {
    storageMap.clear()
    mockLocalStorage.getItem.mockClear()
    mockLocalStorage.setItem.mockClear()
    setActivePinia(createPinia())
  })

  it('keeps all days rendered in highlight mode while dimming days outside the viewport', async () => {
    const { context, viewport } = await setup()
    const targetDay = context.days[1]
    viewport.setWindow(dayStartMs(targetDay), dayEndMs(targetDay))

    const highlight = useViewportHighlight()

    expect(highlight.mode.value).toBe('highlight')
    expect(
      highlight.getRenderedDays(context.days).map((day) => day.day_number),
    ).toEqual([1, 2, 3])
    expect(highlight.classifyDay(context.days[0])).toMatchObject({
      inViewport: false,
      dimmed: true,
      shouldRender: true,
    })
    expect(highlight.classifyDay(context.days[1])).toMatchObject({
      inViewport: true,
      highlighted: true,
      shouldRender: true,
    })
  })

  it('switches to filter mode and persists that choice', async () => {
    const { context, viewport } = await setup()
    const targetDay = context.days[1]
    viewport.setWindow(dayStartMs(targetDay), dayEndMs(targetDay))

    const highlight = useViewportHighlight()
    highlight.toggleMode()

    expect(highlight.mode.value).toBe('filter')
    expect(
      highlight.getRenderedDays(context.days).map((day) => day.day_number),
    ).toEqual([2])
    expect(storageMap.get(STORAGE_KEY)).toContain('"listViewportMode":"filter"')
  })

  it('reads a persisted filter preference on a fresh store instance', async () => {
    storageMap.set(
      STORAGE_KEY,
      JSON.stringify({
        tripCardStyle: 'compact',
        tripViewMode: 'cards',
        listViewportMode: 'filter',
        mapStripHeight: 240,
      }),
    )

    const { viewport } = await setup()
    viewport.reset()

    const highlight = useViewportHighlight()

    expect(highlight.mode.value).toBe('filter')
    expect(highlight.hasVisibleDays.value).toBe(false)
  })
})

describe('sortItemsForList', () => {
  it('sorts timed items before timeless items, then falls back to sort order', () => {
    const result = sortItemsForList([
      { id: 'timeless', sort_order: 0 },
      { id: 'late', time_start: '16:00', sort_order: 2 },
      { id: 'early', time_start: '09:00', sort_order: 1 },
      { id: 'same-time', time_start: '09:00', sort_order: 0 },
    ])

    expect(result.map((item) => item.id)).toEqual([
      'same-time',
      'early',
      'late',
      'timeless',
    ])
  })
})
