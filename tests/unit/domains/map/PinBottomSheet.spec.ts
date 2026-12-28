import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PinBottomSheet from '@/domains/map/components/PinBottomSheet.vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PinView } from '@/domains/map/stores/use-pin-store'

const day: PersistedDay = {
  id: 'day-1',
  trip_id: 'japan-2026',
  format_version: '1.0',
  date: '2026-04-01',
  day_number: 1,
  title: 'Tokyo',
  body: '',
}

const item: PersistedItem = {
  id: 'item-1',
  day_id: 'day-1',
  type: 'activity',
  name: 'Senso-ji',
  time_start: '09:00',
  time_end: '11:00',
  category: 'sightseeing',
  sort_order: 0,
  location: {
    name: 'Senso-ji Temple',
    address: '2-3-1 Asakusa',
    place_id: 'place-123',
  },
}

const poiView: PinView = {
  pin: {
    id: 'poi:trip-1:osm:node/55',
    trip_id: 'japan-2026',
    source: 'poi',
    day_id: null,
    sort_order: null,
    location: {
      lat: 35.6895,
      lng: 139.6917,
      name: 'Ichiran Ramen',
      address: 'Shinjuku, Tokyo',
      place_id: 'fsq-ramen',
    },
    poi_data: {
      fsq_id: 'fsq-ramen',
      name: 'Ichiran Ramen',
      categories: [{ id: 1, name: 'Restaurant', icon_url: '' }],
      rating: 8.5,
      hours: {
        open_now: true,
        display: 'Open now',
      },
      tips: [
        {
          id: 'tip-1',
          text: 'Go early before the queue builds.',
          created_at: '2026-04-01',
        },
      ],
      tips_count: 1,
      fetched_at: '2026-04-08T00:00:00.000Z',
    },
    created_at: '2026-04-08T00:00:00.000Z',
    updated_at: '2026-04-08T00:00:00.000Z',
  },
  enrichment: {
    fsq_id: 'fsq-ramen',
    name: 'Ichiran Ramen',
    categories: [{ id: 1, name: 'Restaurant', icon_url: '' }],
    rating: 8.5,
    hours: {
      open_now: true,
      display: 'Open now',
    },
    tips: [
      {
        id: 'tip-1',
        text: 'Go early before the queue builds.',
        created_at: '2026-04-01',
      },
    ],
    tips_count: 1,
    fetched_at: '2026-04-08T00:00:00.000Z',
  },
  tips: [
    {
      id: 'tip-1',
      text: 'Go early before the queue builds.',
      created_at: '2026-04-01',
    },
  ],
  cached: true,
}

describe('PinBottomSheet', () => {
  it('renders itinerary details and emits close', async () => {
    const wrapper = mount(PinBottomSheet, {
      props: {
        visible: true,
        item,
        day,
      },
    })

    expect(wrapper.text()).toContain('Senso-ji')
    expect(wrapper.text()).toContain('Day 1 · Tokyo')
    expect(wrapper.text()).toContain('sightseeing')
    expect(wrapper.text()).toContain('Senso-ji Temple')
    expect(wrapper.text()).not.toContain('place-123')

    await wrapper.get('button[aria-label="Close"]').trigger('click')
    expect(wrapper.emitted('close')).toEqual([[]])
  })

  it('renders POI enrichment and emits add-to-day actions', async () => {
    const wrapper = mount(PinBottomSheet, {
      props: {
        visible: true,
        item: null,
        day: null,
        pinView: poiView,
        days: [day],
        activeDayId: day.id,
        isOnline: true,
      },
    })

    expect(wrapper.text()).toContain('Result of your search')
    expect(wrapper.text()).toContain('Ichiran Ramen')
    expect(wrapper.text()).toContain('8.5')
    expect(wrapper.text()).toContain('Open now')
    expect(wrapper.text()).toContain('Go early before the queue builds.')

    await wrapper
      .get('button[aria-label="Add to day 1 · Tokyo, Wed 1 Apr"]')
      .trigger('click')

    expect(wrapper.emitted('add-to-day')).toEqual([[day.id]])
  })

  it('says beside the days that the place is not in the plan', async () => {
    const wrapper = mount(PinBottomSheet, {
      props: {
        visible: true,
        item: null,
        day: null,
        pinView: poiView,
        days: [day],
      },
    })
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)

    await wrapper.setProps({ problem: 'This place is not in the plan.' })
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'This place is not in the plan.',
    )
    expect(
      wrapper
        .get('button[aria-label="Add to day 1 · Tokyo, Wed 1 Apr"]')
        .attributes(),
    ).not.toHaveProperty('disabled')
  })

  it('names each day with its date, and repeats nothing from the title', () => {
    const wrapper = mount(PinBottomSheet, {
      props: {
        visible: true,
        item: null,
        day: null,
        pinView: {
          ...poiView,
          enrichment: null,
          tips: [],
          pin: {
            ...poiView.pin,
            poi_data: null,
            location: { lat: 1, lng: 1, name: 'Ichiran Ramen' },
          },
        },
        days: [day],
      },
    })

    expect(wrapper.get('button[aria-label^="Add to day 1"]').text()).toMatch(
      /^Day 1\s+Wed 1 Apr$/,
    )
    expect(wrapper.text().match(/Ichiran Ramen/g)).toHaveLength(1)
    expect(wrapper.find('dt').exists()).toBe(false)
  })
})
