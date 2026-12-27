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
      'Wed 1 Jul',
    )
    expect(articles[1].find('.plan-trip-overview__label').text()).toBe('Day 2')
    expect(articles[1].find('.plan-trip-overview__date').text()).toBe(
      'Thu 2 Jul',
    )
  })

  it('shows stop count (e.g., "3 stops")', () => {
    const wrapper = mount(PlanTripOverview, {
      props: { days: makeDays() },
    })

    const counts = wrapper.findAll('.plan-trip-overview__count')
    expect(counts[0].text()).toBe('3 stops')
    expect(counts[1].text()).toBe('1 stop')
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
      expect(strip.find('[role="img"]').exists()).toBe(true)
    }
  })

  it('draws the evening too, on the same hours for every day', () => {
    const days = [
      {
        ...makeDays()[0],
        items: [
          makeItem({ id: 'noon', time_start: '12:00', time_end: '15:00' }),
          makeItem({ id: 'late', time_start: '21:00', time_end: '01:00' }),
          makeItem({ id: 'open' }),
        ],
      },
      makeDays()[1],
    ]
    const wrapper = mount(PlanTripOverview, { props: { days } })
    const [first, second] = wrapper.findAll('[role="img"]')
    expect(first.attributes('aria-label')).toBe('Times of Day 1')

    const marks = first
      .findAll('.day-hours__stop')
      .map(({ element }) => (element as HTMLElement).style)
    expect(marks).toHaveLength(2)
    expect(Number.parseFloat(marks[0].width)).toBeCloseTo(100 / 6)
    // The second stop ends after midnight, so its mark ends with the day.
    const { insetInlineStart, width } = marks[1]
    expect(
      Number.parseFloat(insetInlineStart) + Number.parseFloat(width),
    ).toBeCloseTo(100)

    const hours = (strip: typeof first) =>
      strip.findAll('.day-hours__hour').map((hour) => hour.text())
    expect(hours(first)).toEqual(['06', '09', '12', '15', '18', '21'])
    expect(hours(second)).toEqual(hours(first))
  })
})
