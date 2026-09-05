import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { FullTrip } from '@/domains/trip/models/persisted'
import ItemListFallbackView from '@/domains/itinerary/components/ItemListFallbackView.vue'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import {
  dayEndMs,
  dayStartMs,
  useTripViewportStore,
} from '@/domains/itinerary/stores/trip-viewport-store'
import { usePreferencesStore } from '@/shared/stores/preferences-store'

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
        cities: ['Tokyo'],
        body: '',
      },
      {
        id: 'day-2',
        trip_id: 'japan-2026',
        format_version: '1.0',
        date: '2026-04-02',
        day_number: 2,
        cities: ['Kyoto'],
        body: '',
      },
      {
        id: 'day-3',
        trip_id: 'japan-2026',
        format_version: '1.0',
        date: '2026-04-03',
        day_number: 3,
        cities: ['Osaka'],
        body: '',
      },
    ],
    items: [
      {
        id: 'item-1',
        day_id: 'day-1',
        type: 'meal',
        name: 'Timeless Snack',
        sort_order: 1,
      },
      {
        id: 'item-2',
        day_id: 'day-1',
        type: 'activity',
        name: 'Morning Walk',
        time_start: '09:00',
        sort_order: 0,
      },
      {
        id: 'item-3',
        day_id: 'day-2',
        type: 'activity',
        name: 'Temple Visit',
        time_start: '10:00',
        sort_order: 0,
      },
    ],
    tags: [],
  }
}

async function setup() {
  const context = useTripContextStore()
  const fullTrip = makeFullTrip()
  await context.loadTrip(
    fullTrip.trip.slug,
    vi.fn().mockResolvedValue(fullTrip),
  )
  const viewport = useTripViewportStore()
  return { context, viewport }
}

describe('ItemListFallbackView', () => {
  beforeEach(() => {
    storageMap.clear()
    mockLocalStorage.getItem.mockClear()
    mockLocalStorage.setItem.mockClear()
    setActivePinia(createPinia())
  })

  it('renders grouped day sections and sorts timed items before timeless items', async () => {
    const { context, viewport } = await setup()
    viewport.setWindow(dayStartMs(context.days[1]), dayEndMs(context.days[1]))

    const wrapper = mount(ItemListFallbackView, {
      props: {
        days: context.days,
        itemsByDayId: context.itemsByDayId,
      },
    })

    expect(wrapper.text()).toContain('Day 1')
    expect(wrapper.text()).toContain('Tokyo')

    const dayOneRows = wrapper
      .get('[data-day-id="day-1"]')
      .findAll('[data-item-id]')
      .map((row) => row.text().replace(/\s+/g, ' ').trim())

    expect(dayOneRows?.[0]).toContain('09:00')
    expect(dayOneRows?.[0]).toContain('Morning Walk')
    expect(dayOneRows?.[1]).toContain('—')
    expect(dayOneRows?.[1]).toContain('Timeless Snack')
    expect(wrapper.get('[data-day-id="day-1"]').classes()).toContain(
      'opacity-45',
    )
  })

  it('shows the filter-mode empty state when the visible window has no items', async () => {
    const { context, viewport } = await setup()
    const preferences = usePreferencesStore()
    preferences.setListViewportMode('filter')
    viewport.setWindow(dayStartMs(context.days[2]), dayEndMs(context.days[2]))

    const wrapper = mount(ItemListFallbackView, {
      props: {
        days: context.days,
        itemsByDayId: context.itemsByDayId,
      },
    })

    expect(wrapper.text()).toContain('No items in this window')
    expect(wrapper.text()).not.toContain('Day 1')
    expect(wrapper.text()).not.toContain('Day 2')
  })

  it('emits select-item when an item row is clicked', async () => {
    const { context, viewport } = await setup()
    viewport.setWindow(dayStartMs(context.days[0]), dayEndMs(context.days[0]))

    const wrapper = mount(ItemListFallbackView, {
      props: {
        days: context.days,
        itemsByDayId: context.itemsByDayId,
      },
    })

    await wrapper.get('[data-item-select="item-2"]').trigger('click')

    expect(wrapper.emitted('select-item')?.[0]?.[0]).toMatchObject({
      id: 'item-2',
      name: 'Morning Walk',
    })
  })
})
