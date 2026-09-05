import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import PlanTripOverview from '@/domains/itinerary/components/PlanTripOverview.vue'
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
      makeItem({
        id: 'i-2',
        day_id: 'day-1',
        name: 'Lunch',
        time_start: '12:00',
      }),
      makeItem({ id: 'i-3', day_id: 'day-1', name: 'Museum' }),
    ],
  },
  {
    id: 'day-2',
    dateISO: '2026-07-02',
    label: 'Day 2',
    items: [
      makeItem({
        id: 'i-4',
        day_id: 'day-2',
        name: 'Beach',
        time_start: '09:00',
      }),
    ],
  },
]

/* ── tests ── */

describe('PlanTripOverview', () => {
  it('renders one article per day', () => {
    const wrapper = mount(PlanTripOverview, {
      props: { days: makeDays() },
    })

    const articles = wrapper.findAll('article.plan-trip-overview__day')
    expect(articles).toHaveLength(2)
  })

  it('displays each day label and date', () => {
    const wrapper = mount(PlanTripOverview, {
      props: { days: makeDays() },
    })

    const articles = wrapper.findAll('article.plan-trip-overview__day')
    expect(articles[0].find('.plan-trip-overview__label').text()).toBe('Day 1')
    expect(articles[0].find('.plan-trip-overview__date').text()).toBe(
      '2026-07-01',
    )
    expect(articles[1].find('.plan-trip-overview__label').text()).toBe('Day 2')
    expect(articles[1].find('.plan-trip-overview__date').text()).toBe(
      '2026-07-02',
    )
  })

  it('shows item count (e.g., "3 items")', () => {
    const wrapper = mount(PlanTripOverview, {
      props: { days: makeDays() },
    })

    const counts = wrapper.findAll('.plan-trip-overview__count')
    expect(counts[0].text()).toBe('3 items')
    expect(counts[1].text()).toBe('1 items')
  })

  it('marks today with plan-trip-overview__day--today class', () => {
    const wrapper = mount(PlanTripOverview, {
      props: { days: makeDays(), todayId: 'day-2' },
    })

    const articles = wrapper.findAll('article.plan-trip-overview__day')
    expect(articles[0].classes()).not.toContain(
      'plan-trip-overview__day--today',
    )
    expect(articles[1].classes()).toContain('plan-trip-overview__day--today')
  })

  it('emits selectDay with day ID when a day card is clicked', async () => {
    const wrapper = mount(PlanTripOverview, {
      props: { days: makeDays() },
    })

    const articles = wrapper.findAll('article.plan-trip-overview__day')
    await articles[1].trigger('click')
    expect(wrapper.emitted('selectDay')).toEqual([['day-2']])
  })

  it('emits selectDay when Enter is pressed on a day card (keyboard a11y)', async () => {
    const wrapper = mount(PlanTripOverview, {
      props: { days: makeDays() },
    })

    const articles = wrapper.findAll('article.plan-trip-overview__day')
    await articles[0].trigger('keydown.enter')
    expect(wrapper.emitted('selectDay')).toEqual([['day-1']])
  })

  it('emits selectDay when Space is pressed on a day card (WCAG 2.1.1)', async () => {
    const wrapper = mount(PlanTripOverview, {
      props: { days: makeDays() },
    })

    const articles = wrapper.findAll('article.plan-trip-overview__day')
    await articles[0].trigger('keydown.space')
    expect(wrapper.emitted('selectDay')).toEqual([['day-1']])
  })

  it('renders DayInkStrip for each day (strip container exists)', () => {
    const wrapper = mount(PlanTripOverview, {
      props: { days: makeDays() },
    })

    const strips = wrapper.findAll('.plan-trip-overview__strip')
    expect(strips).toHaveLength(2)
    // Each strip should contain the DayInkStrip SVG
    for (const strip of strips) {
      expect(strip.find('svg').exists()).toBe(true)
    }
  })
})
