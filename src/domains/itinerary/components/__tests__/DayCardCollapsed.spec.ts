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
    expect(wrapper.text()).toContain('3 stops')
  })

  it('renders singular "item" for a single item', () => {
    const wrapper = mount(DayCardCollapsed, {
      props: { day: makeDay(), items: [makeItem()] },
    })
    expect(wrapper.text()).toContain('1 stop')
    expect(wrapper.text()).not.toContain('1 items')
  })

  it('emits toggle when clicked', async () => {
    const wrapper = mount(DayCardCollapsed, {
      props: { day: makeDay(), items: [] },
    })
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('toggle')).toHaveLength(1)
  })

  it('shows the date in words, the name and the first time', () => {
    const wrapper = mount(DayCardCollapsed, {
      props: {
        day: makeDay({ title: 'Castle and aquarium' }),
        items: [
          makeItem({ id: 'none' }),
          makeItem({ id: 'late', time_start: '14:00' }),
          makeItem({ id: 'early', time_start: '09:00', sort_order: 1 }),
        ],
      },
    })
    expect(wrapper.text()).toContain('Wed 1 Apr')
    expect(wrapper.get('.tabiki-hand').text()).toBe('Castle and aquarium')
    expect(wrapper.text()).toContain('09:00')
    expect(wrapper.text()).not.toContain('14:00')
  })

  it('leaves out a time that nobody planned', () => {
    const wrapper = mount(DayCardCollapsed, {
      props: { day: makeDay(), items: [makeItem()] },
    })
    expect(wrapper.text()).not.toContain(':')
  })

  it('marks today and says that the day is closed', () => {
    const wrapper = mount(DayCardCollapsed, {
      props: { day: makeDay(), items: [], isToday: true },
    })
    const row = wrapper.get('button')
    expect(row.attributes('aria-current')).toBe('date')
    expect(row.attributes('aria-expanded')).toBe('false')
  })
})
