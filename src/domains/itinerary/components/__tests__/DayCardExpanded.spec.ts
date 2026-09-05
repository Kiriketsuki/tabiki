import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import DayCardExpanded from '../DayCardExpanded.vue'
import ItemRow from '../ItemRow.vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

vi.mock('@/domains/trip/stores/trip-context-store', () => ({
  useTripContextStore: () => ({
    bookingLinksByItemId: new Map(),
  }),
}))

function makeDay(overrides: Partial<PersistedDay> = {}): PersistedDay {
  return {
    id: 'day-1',
    trip_id: 'trip-1',
    format_version: '1',
    date: '2026-04-01',
    day_number: 1,
    body: '',
    ...overrides,
  }
}

function makeItem(overrides: Partial<PersistedItem> = {}): PersistedItem {
  return {
    id: 'item-1',
    day_id: 'day-1',
    type: 'activity',
    name: 'Visit temple',
    sort_order: 0,
    ...overrides,
  }
}

describe('DayCardExpanded', () => {
  it('renders all items as ItemRow components', () => {
    const items = [
      makeItem({ id: 'i1', time_start: '09:00' }),
      makeItem({ id: 'i2', time_start: '14:00', sort_order: 1 }),
      makeItem({ id: 'i3', sort_order: 2 }),
    ]
    const wrapper = mount(DayCardExpanded, {
      props: { day: makeDay(), items },
    })
    const rows = wrapper.findAllComponents(ItemRow)
    expect(rows).toHaveLength(3)
  })

  it('shows empty state when items is empty', () => {
    const wrapper = mount(DayCardExpanded, {
      props: { day: makeDay(), items: [] },
    })
    expect(wrapper.text()).toContain('No items planned for this day')
  })

  it('emits toggle when collapse button is clicked', async () => {
    const wrapper = mount(DayCardExpanded, {
      props: { day: makeDay(), items: [] },
    })
    const button = wrapper.find('button[aria-label="Collapse day"]')
    await button.trigger('click')
    expect(wrapper.emitted('toggle')).toHaveLength(1)
  })

  it('renders timed items before timeless items', () => {
    const items = [
      makeItem({ id: 'timeless', name: 'Explore Shinjuku', sort_order: 0 }),
      makeItem({
        id: 'timed',
        name: 'Flight NH201',
        time_start: '09:00',
        sort_order: 1,
      }),
    ]
    const wrapper = mount(DayCardExpanded, {
      props: { day: makeDay(), items },
    })
    const rows = wrapper.findAllComponents(ItemRow)
    expect((rows[0].props() as { item: PersistedItem }).item.name).toBe(
      'Flight NH201',
    )
    expect((rows[1].props() as { item: PersistedItem }).item.name).toBe(
      'Explore Shinjuku',
    )
  })

  it('uses sort_order as a tiebreaker when timed items share the same start time', () => {
    const items = [
      makeItem({
        id: 'late',
        name: 'Later in manual order',
        time_start: '09:00',
        sort_order: 2,
      }),
      makeItem({
        id: 'early',
        name: 'Earlier in manual order',
        time_start: '09:00',
        sort_order: 0,
      }),
      makeItem({
        id: 'middle',
        name: 'Middle in manual order',
        time_start: '09:00',
        sort_order: 1,
      }),
    ]
    const wrapper = mount(DayCardExpanded, {
      props: { day: makeDay(), items },
    })
    const names = wrapper
      .findAllComponents(ItemRow)
      .map((row) => (row.props() as { item: PersistedItem }).item.name)

    expect(names).toEqual([
      'Earlier in manual order',
      'Middle in manual order',
      'Later in manual order',
    ])
  })

  it('uses project token classes for the expanded card surface', () => {
    const wrapper = mount(DayCardExpanded, {
      props: { day: makeDay(), items: [] },
    })

    expect(wrapper.classes()).toEqual(
      expect.arrayContaining(['rounded-card', 'border-border', 'bg-card']),
    )
  })
})
