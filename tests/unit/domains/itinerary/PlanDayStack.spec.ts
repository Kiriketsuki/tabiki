import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import PlanDayStack from '@/domains/itinerary/components/PlanDayStack.vue'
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

const makeDays = () => [
  {
    id: 'day-1',
    dateISO: '2026-07-01',
    label: 'Day 1',
    items: [
      makeItem({
        id: 'i-1',
        day_id: 'day-1',
        name: 'Hike',
        time_start: '08:00',
      }),
    ],
  },
  {
    id: 'day-2',
    dateISO: '2026-07-02',
    label: 'Day 2',
    items: [
      makeItem({
        id: 'i-2',
        day_id: 'day-2',
        name: 'Beach',
        time_start: '10:00',
      }),
    ],
  },
]

/* ── tests ── */

describe('PlanDayStack', () => {
  it('renders one article per day with label and date', () => {
    const wrapper = mount(PlanDayStack, {
      props: { days: makeDays() },
      global: { stubs: { ItemInlineEditor: true } },
    })

    const articles = wrapper.findAll('article.plan-day-stack__day')
    expect(articles).toHaveLength(2)

    expect(articles[0].find('.plan-day-stack__title').text()).toBe('Day 1')
    expect(articles[0].find('.plan-day-stack__date').text()).toBe('2026-07-01')
    expect(articles[1].find('.plan-day-stack__title').text()).toBe('Day 2')
    expect(articles[1].find('.plan-day-stack__date').text()).toBe('2026-07-02')
  })

  it('marks today with plan-day-stack__day--today class', () => {
    const wrapper = mount(PlanDayStack, {
      props: { days: makeDays(), todayId: 'day-2' },
      global: { stubs: { ItemInlineEditor: true } },
    })

    const articles = wrapper.findAll('article.plan-day-stack__day')
    expect(articles[0].classes()).not.toContain('plan-day-stack__day--today')
    expect(articles[1].classes()).toContain('plan-day-stack__day--today')
  })

  it('renders the "+ Add day" button at the bottom', () => {
    const wrapper = mount(PlanDayStack, {
      props: { days: makeDays() },
      global: { stubs: { ItemInlineEditor: true } },
    })

    const addBtn = wrapper.find('.plan-day-stack__add-day')
    expect(addBtn.exists()).toBe(true)
    expect(addBtn.text()).toContain('Add day')
  })

  it('emits addDay when the "+ Add day" button is clicked', async () => {
    const wrapper = mount(PlanDayStack, {
      props: { days: makeDays() },
      global: { stubs: { ItemInlineEditor: true } },
    })

    await wrapper.find('.plan-day-stack__add-day').trigger('click')
    expect(wrapper.emitted('addDay')).toHaveLength(1)
  })

  it('day articles contain a DayInkStrip (SVG rendered)', () => {
    const wrapper = mount(PlanDayStack, {
      props: { days: makeDays() },
      global: { stubs: { ItemInlineEditor: true } },
    })

    const articles = wrapper.findAll('article.plan-day-stack__day')
    for (const article of articles) {
      expect(article.find('svg').exists()).toBe(true)
    }
  })
})
