import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import SheetPlanTab from '../SheetPlanTab.vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'

function makeDay(id: string, dayNumber: number): PersistedDay {
  return {
    id,
    trip_id: 'trip-1',
    format_version: '1',
    date: `2026-04-0${dayNumber}`,
    day_number: dayNumber,
    title: `Day ${dayNumber}`,
    body: '',
  }
}

function makePin(id: string): PersistedPin {
  return {
    id,
    trip_id: 'trip-1',
    source: 'user',
    day_id: null,
    sort_order: null,
    location: { lat: 0, lng: 0, name: 'Test' },
    poi_data: null,
    created_at: '2026-04-24T00:00:00Z',
    updated_at: '2026-04-24T00:00:00Z',
  }
}

function makeItem(id: string, dayId: string, sortOrder: number): PersistedItem {
  return {
    id,
    day_id: dayId,
    type: 'activity',
    name: `Item ${id}`,
    sort_order: sortOrder,
  }
}

vi.mock('../ItemExpandedPopover.vue', () => ({
  default: { name: 'ItemExpandedPopover', template: '<div />' },
}))

vi.mock('../DayList.vue', () => ({
  default: {
    name: 'DayList',
    props: ['days', 'itemsByDayId', 'isAddingDay'],
    emits: ['add-day', 'create-item', 'select-item'],
    template: `
      <div data-testid="day-list" :data-is-adding-day="String(Boolean(isAddingDay))">
        <button
          type="button"
          data-testid="add-day"
          :disabled="isAddingDay"
          @click="$emit('add-day')"
        >
          Add day
        </button>
        <button
          type="button"
          data-testid="create-item"
          @click="$emit('create-item', days[1]?.id ?? days[0]?.id)"
        >
          Create item
        </button>
        <button
          type="button"
          data-testid="select-item"
          @click="$emit('select-item', itemsByDayId.get(days[0]?.id)?.[0])"
        >
          Select item
        </button>
      </div>
    `,
  },
}))

vi.mock('../PlanHourColumn.vue', () => ({
  DEFAULT_HOUR_START: 6,
  DEFAULT_HOUR_END: 22,
  default: {
    name: 'PlanHourColumn',
    props: ['day'],
    template: '<div data-testid="hour-column">{{ day?.id }}</div>',
  },
}))

vi.mock('../UnscheduledSwimlane.vue', () => ({
  default: {
    name: 'UnscheduledSwimlane',
    props: ['pins', 'days', 'assigningPinId'],
    emits: ['assign'],
    template: `
      <div data-testid="unscheduled-swimlane">
        <button
          type="button"
          data-testid="assign-pin"
          @click="$emit('assign', { pin: pins[0], dayId: 'day-1' })"
        >
          Assign
        </button>
      </div>
    `,
  },
}))

vi.mock('../PlanTripOverview.vue', () => ({
  default: {
    name: 'PlanTripOverview',
    props: ['days'],
    emits: ['selectDay'],
    template: `
      <div data-testid="trip-overview">
        <button
          type="button"
          data-testid="select-trip-day"
          @click="$emit('selectDay', days[1]?.id ?? days[0]?.id)"
        >
          Select trip day
        </button>
      </div>
    `,
  },
}))

describe('SheetPlanTab', () => {
  it('uses the selected trip day when computing the window label', async () => {
    const dayOne = makeDay('day-1', 1)
    const dayTwo = makeDay('day-2', 2)
    const wrapper = mount(SheetPlanTab, {
      props: {
        tripTitle: 'Japan 2026',
        days: [dayOne, dayTwo],
        itemsByDayId: new Map([
          ['day-1', [makeItem('item-day-1', 'day-1', 0)]],
          ['day-2', [makeItem('item-day-2', 'day-2', 0)]],
        ]),
      },
    })

    expect(wrapper.find('.plan-tab__scrubber-toggle .mono').text()).toBe('D1')

    await wrapper.get('.plan-tab__scrubber-toggle').trigger('click')
    await wrapper.findAll('.plan-tab__zoom-btn')[2].trigger('click')
    await wrapper.get('[data-testid="select-trip-day"]').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.plan-tab__scrubber-toggle .mono').text()).toBe('D2')
  })

  it('forwards create-item and select-item from the day list', async () => {
    const selectedItem = makeItem('item-day-1', 'day-1', 0)
    const wrapper = mount(SheetPlanTab, {
      props: {
        days: [makeDay('day-1', 1), makeDay('day-2', 2)],
        itemsByDayId: new Map([
          ['day-1', [selectedItem]],
          ['day-2', []],
        ]),
      },
    })

    await wrapper.get('[data-testid="create-item"]').trigger('click')
    await wrapper.get('[data-testid="select-item"]').trigger('click')

    expect(wrapper.emitted('createItem')).toEqual([['day-2']])
    expect(wrapper.emitted('selectItem')).toEqual([[selectedItem]])
  })

  it('forwards add-day from the day list', async () => {
    const wrapper = mount(SheetPlanTab, {
      props: {
        days: [makeDay('day-1', 1)],
        itemsByDayId: new Map([['day-1', []]]),
      },
    })

    await wrapper.get('[data-testid="add-day"]').trigger('click')

    expect(wrapper.emitted('addDay')).toEqual([[]])
  })

  it('forwards isAddingDay to the day list and suppresses add-day while busy', async () => {
    const wrapper = mount(SheetPlanTab, {
      props: {
        days: [makeDay('day-1', 1)],
        itemsByDayId: new Map([['day-1', []]]),
        isAddingDay: true,
      },
    })

    expect(
      wrapper.get('[data-testid="day-list"]').attributes('data-is-adding-day'),
    ).toBe('true')
    expect(
      wrapper.get('[data-testid="add-day"]').attributes('disabled'),
    ).toBeDefined()

    await wrapper.get('[data-testid="add-day"]').trigger('click')

    expect(wrapper.emitted('addDay')).toBeUndefined()
  })

  it('disables the hour-empty add-day button while busy', async () => {
    const wrapper = mount(SheetPlanTab, {
      props: {
        days: [],
        itemsByDayId: new Map(),
        isAddingDay: true,
      },
    })

    await wrapper.get('.plan-tab__scrubber-toggle').trigger('click')
    await wrapper.findAll('.plan-tab__zoom-btn')[0].trigger('click')

    expect(
      wrapper.get('.plan-tab__hour-empty-btn').attributes('disabled'),
    ).toBeDefined()
  })

  it('shows inline empty state when no itinerary items and no unscheduled pins', () => {
    const wrapper = mount(SheetPlanTab, {
      props: {
        days: [makeDay('day-1', 1)],
        itemsByDayId: new Map([['day-1', []]]),
        unscheduledPins: [],
      },
    })

    const emptyState = wrapper.find('.plan-tab__inline-empty')
    expect(emptyState.exists()).toBe(true)
    expect(emptyState.text()).toContain('Tap the map or add a stop')
  })

  it('hides inline empty state when unscheduled pins exist', () => {
    const wrapper = mount(SheetPlanTab, {
      props: {
        days: [makeDay('day-1', 1)],
        itemsByDayId: new Map([['day-1', []]]),
        unscheduledPins: [makePin('pin-1')],
      },
    })

    expect(wrapper.find('.plan-tab__inline-empty').exists()).toBe(false)
  })

  it('hides inline empty state when itinerary items exist', () => {
    const wrapper = mount(SheetPlanTab, {
      props: {
        days: [makeDay('day-1', 1)],
        itemsByDayId: new Map([['day-1', [makeItem('item-1', 'day-1', 0)]]]),
        unscheduledPins: [],
      },
    })

    expect(wrapper.find('.plan-tab__inline-empty').exists()).toBe(false)
  })

  it('forwards assign from UnscheduledSwimlane as assignPin', async () => {
    const wrapper = mount(SheetPlanTab, {
      props: {
        days: [makeDay('day-1', 1)],
        itemsByDayId: new Map([['day-1', []]]),
        unscheduledPins: [makePin('pin-1')],
      },
    })

    await wrapper.get('[data-testid="assign-pin"]').trigger('click')

    expect(wrapper.emitted('assignPin')).toEqual([
      [{ pin: makePin('pin-1'), dayId: 'day-1' }],
    ])
  })
})
