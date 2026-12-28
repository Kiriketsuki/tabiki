import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import DayCardExpanded from '../DayCardExpanded.vue'
import DayWordsWindow from '../DayWordsWindow.vue'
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
    expect(wrapper.text()).toContain('No stops on this day yet')
  })

  it('holds the window for the words only while it is open', async () => {
    const wrapper = mount(DayCardExpanded, {
      props: { day: makeDay({ body: 'Take the tram' }), items: [] },
      global: { stubs: { DayWordsWindow: true } },
    })
    const words = () => wrapper.findComponent(DayWordsWindow)
    expect(words().exists()).toBe(false)
    await wrapper.get('.open-day__notes').trigger('click')
    expect(words().props()).toMatchObject({ open: true, start: 'note' })
    words().vm.$emit('close')
    await wrapper.vm.$nextTick()
    expect(words().exists()).toBe(false)
  })

  it('fills the lines of the tape with words, not with empty lines', () => {
    const body = 'First line\n\nSecond line\n  \n\nThird line'
    const wrapper = mount(DayCardExpanded, {
      props: { day: makeDay({ body }), items: [] },
    })
    expect(wrapper.get('.open-day__note').element.textContent).toBe(
      'First line\nSecond line\nThird line',
    )
  })

  it('emits toggle when collapse button is clicked', async () => {
    const wrapper = mount(DayCardExpanded, {
      props: { day: makeDay(), items: [] },
    })
    const button = wrapper.find('button[aria-label="Close this day"]')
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

  it('numbers the stops as the map does and marks the next one', () => {
    const items = [
      makeItem({ id: 'timeless', sort_order: 0 }),
      makeItem({ id: 'second', time_start: '14:00', sort_order: 1 }),
      makeItem({ id: 'first', time_start: '09:00', sort_order: 2 }),
    ]
    const wrapper = mount(DayCardExpanded, {
      props: { day: makeDay(), items, nextItemId: 'second' },
    })
    const rows = wrapper.findAllComponents(ItemRow)
    expect(
      rows.map((row) => {
        // Plain tsc does not know the props of a component, so the test names them.
        const { item, number, mark } = row.props()
        return [(item as { id: string }).id, number, mark]
      }),
    ).toEqual([
      ['first', 1, 'past'],
      ['second', 2, 'next'],
      ['timeless', 3, undefined],
    ])
    expect(rows[1].text()).toContain('Next')
  })

  it('says "Now" while a stop runs, and does not make it grey', async () => {
    const items = [
      makeItem({ id: 'over', time_start: '08:00' }),
      makeItem({ id: 'running', time_start: '09:00' }),
      makeItem({ id: 'next', time_start: '14:00' }),
    ]
    const wrapper = mount(DayCardExpanded, {
      props: { day: makeDay(), items, nextItemId: 'next' },
    })
    const states = () =>
      wrapper
        .findAll('.stop')
        .map((stop) => [
          stop.attributes('data-mark'),
          stop.find('.stop__state').exists()
            ? stop.get('.stop__state').text()
            : undefined,
        ])
    expect(states()[1]).toEqual(['past', undefined])

    await wrapper.setProps({ nowItemIds: ['running'] })
    expect(states()).toEqual([
      ['past', undefined],
      [undefined, 'Now'],
      ['next', 'Next'],
    ])
    await wrapper.setProps({ nowItemIds: ['next'] })
    expect(states()[2]).toEqual(['next', 'Now'])
  })

  it('keeps the place, the length and a skipped stop in words', () => {
    const wrapper = mount(DayCardExpanded, {
      props: {
        day: makeDay(),
        items: [
          makeItem({
            time_start: '09:00',
            duration: 90,
            skipped: true,
            location: { name: 'Rossio Square', lat: 38.7, lng: -9.1 },
          }),
        ],
      },
    })
    const text = wrapper.getComponent(ItemRow).text()
    expect(text).toContain('Rossio Square')
    expect(text).toContain('1 h 30 min')
    expect(text).toContain('Skipped')
  })
})
