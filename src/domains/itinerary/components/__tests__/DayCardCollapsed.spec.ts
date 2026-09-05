import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import DayCardCollapsed from '../DayCardCollapsed.vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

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

describe('DayCardCollapsed', () => {
  it('renders "Day N" where N is day.day_number', () => {
    const wrapper = mount(DayCardCollapsed, {
      props: { day: makeDay({ day_number: 3 }), items: [] },
    })
    expect(wrapper.text()).toContain('Day 3')
  })

  it('renders item count text for multiple items', () => {
    const items = [
      makeItem({ id: 'i1' }),
      makeItem({ id: 'i2' }),
      makeItem({ id: 'i3' }),
    ]
    const wrapper = mount(DayCardCollapsed, {
      props: { day: makeDay(), items },
    })
    expect(wrapper.text()).toContain('3 items')
  })

  it('renders singular "item" for a single item', () => {
    const wrapper = mount(DayCardCollapsed, {
      props: { day: makeDay(), items: [makeItem()] },
    })
    expect(wrapper.text()).toContain('1 item')
    expect(wrapper.text()).not.toContain('1 items')
  })

  it('emits toggle when clicked', async () => {
    const wrapper = mount(DayCardCollapsed, {
      props: { day: makeDay(), items: [] },
    })
    await wrapper.trigger('click')
    expect(wrapper.emitted('toggle')).toHaveLength(1)
  })

  it('renders the mini timeline bar container', () => {
    const wrapper = mount(DayCardCollapsed, {
      props: { day: makeDay(), items: [] },
    })
    const bar = wrapper.find('.rounded-full.bg-surface')
    expect(bar.exists()).toBe(true)
  })

  it('renders solid fallback bar when items have no time_start', () => {
    const items = [makeItem({ time_start: undefined })]
    const wrapper = mount(DayCardCollapsed, {
      props: { day: makeDay(), items },
    })
    const fallback = wrapper.find('.bg-border.rounded-full')
    expect(fallback.exists()).toBe(true)
  })

  it('clamps marginLeft to 0 for overlapping items', () => {
    const items = [
      makeItem({
        id: 'i1',
        time_start: '09:00',
        duration: 120,
        type: 'activity',
        sort_order: 0,
      }),
      makeItem({
        id: 'i2',
        time_start: '10:00',
        duration: 120,
        type: 'activity',
        sort_order: 1,
      }),
    ]
    const wrapper = mount(DayCardCollapsed, {
      props: { day: makeDay(), items },
    })
    const segments = wrapper.findAll('.min-w-\\[2px\\]')
    expect(segments.length).toBe(2)
    for (const seg of segments) {
      const style = seg.attributes('style') ?? ''
      const match = style.match(/margin-left:\s*([-\d.]+)/)
      const ml = match ? parseFloat(match[1]) : 0
      expect(ml).toBeGreaterThanOrEqual(0)
    }
  })

  it('renders timeline segments when items have time_start', () => {
    const items = [
      makeItem({
        id: 'i1',
        time_start: '09:00',
        duration: 60,
        type: 'transport',
      }),
      makeItem({
        id: 'i2',
        time_start: '14:00',
        duration: 120,
        type: 'activity',
        sort_order: 1,
      }),
    ]
    const wrapper = mount(DayCardCollapsed, {
      props: { day: makeDay(), items },
    })
    const fallback = wrapper.find('.bg-border.rounded-full')
    expect(fallback.exists()).toBe(false)
    const segments = wrapper.findAll('.min-w-\\[2px\\]')
    expect(segments.length).toBe(2)
  })

  it('uses project token classes for the card surface', () => {
    const wrapper = mount(DayCardCollapsed, {
      props: { day: makeDay(), items: [] },
    })

    expect(wrapper.classes()).toEqual(
      expect.arrayContaining(['rounded-card', 'border-border', 'bg-card']),
    )
  })
})
