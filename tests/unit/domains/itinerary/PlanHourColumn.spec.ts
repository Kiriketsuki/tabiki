import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import PlanHourColumn from '@/domains/itinerary/components/PlanHourColumn.vue'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

/* ── helpers ── */

const makeItem = (overrides: Partial<PersistedItem> = {}): PersistedItem =>
  ({
    id: 'item-1',
    day_id: 'day-1',
    type: 'activity',
    name: 'Test Activity',
    sort_order: 0,
    ...overrides,
  }) as PersistedItem

const makeDay = (items: PersistedItem[] = []) => ({
  id: 'day-1',
  dateISO: '2026-07-01',
  label: 'Day 1',
  items,
})

/* ── tests ── */

describe('PlanHourColumn', () => {
  it('renders the day label and date', () => {
    const wrapper = mount(PlanHourColumn, {
      props: { day: makeDay() },
    })

    expect(wrapper.find('.plan-hour-column__title').text()).toBe('Day 1')
    expect(wrapper.find('.plan-hour-column__date').text()).toBe('Wed 1 Jul')
  })

  it('renders hour labels from 06:00 to 22:00 (17 ticks)', () => {
    const wrapper = mount(PlanHourColumn, {
      props: { day: makeDay() },
    })

    const ticks = wrapper.findAll('.plan-hour-column__tick-label')
    expect(ticks).toHaveLength(17)
    expect(ticks[0].text()).toBe('06:00')
    expect(ticks[ticks.length - 1].text()).toBe('22:00')
  })

  it('items with time_start and time_end are positioned in the grid', () => {
    const scheduled = makeItem({
      id: 'scheduled-1',
      name: 'Morning Run',
      time_start: '08:00',
      time_end: '09:00',
    })

    const wrapper = mount(PlanHourColumn, {
      props: { day: makeDay([scheduled]) },
    })

    const items = wrapper.findAll('.plan-hour-column__item')
    expect(items).toHaveLength(1)
    expect(items[0].text()).toContain('Morning Run')
  })

  it('gives the keyboard and reader the same time order as the graph', () => {
    const day = makeDay([
      makeItem({ id: 'noon', name: 'Lunch', time_start: '12:00' }),
      makeItem({ id: 'early', name: 'Market', time_start: '09:00' }),
    ])
    const wrapper = mount(PlanHourColumn, { props: { day } })
    expect(
      wrapper
        .findAll('.plan-hour-column__item-name')
        .map((part) => part.text()),
    ).toEqual(['Market', 'Lunch'])
  })

  it('items without time_start appear in the unscheduled bucket', () => {
    const unscheduled = makeItem({ id: 'unsched-1', name: 'Free Exploration' })

    const wrapper = mount(PlanHourColumn, {
      props: { day: makeDay([unscheduled]) },
    })

    const bucket = wrapper.find('.plan-hour-column__unscheduled')
    expect(bucket.exists()).toBe(true)
    expect(bucket.text()).toContain('Free Exploration')
  })

  it('unscheduled section is hidden when all items have times', () => {
    const scheduled = makeItem({
      id: 'sched-1',
      name: 'Lunch',
      time_start: '12:00',
      time_end: '13:00',
    })

    const wrapper = mount(PlanHourColumn, {
      props: { day: makeDay([scheduled]) },
    })

    expect(wrapper.find('.plan-hour-column__unscheduled').exists()).toBe(false)
  })

  it('emits selectItem with item ID when a scheduled item is clicked', async () => {
    const scheduled = makeItem({
      id: 'click-sched',
      name: 'Museum Visit',
      time_start: '10:00',
      time_end: '12:00',
    })

    const wrapper = mount(PlanHourColumn, {
      props: { day: makeDay([scheduled]) },
    })

    await wrapper.find('.plan-hour-column__item').trigger('click')
    expect(wrapper.emitted('selectItem')).toEqual([['click-sched']])
  })

  it('emits selectItem with item ID when an unscheduled item is clicked', async () => {
    const unscheduled = makeItem({ id: 'click-unsched', name: 'Shopping' })

    const wrapper = mount(PlanHourColumn, {
      props: { day: makeDay([unscheduled]) },
    })

    await wrapper.find('.plan-hour-column__unscheduled-btn').trigger('click')
    expect(wrapper.emitted('selectItem')).toEqual([['click-unsched']])
  })
})
