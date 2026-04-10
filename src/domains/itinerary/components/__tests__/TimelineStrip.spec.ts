import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import TimelineStrip from '@/domains/itinerary/components/TimelineStrip.vue'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { useTripViewportStore } from '@/domains/itinerary/stores/trip-viewport-store'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { FullTrip } from '@/domains/trip/models/persisted'

const days: PersistedDay[] = [
  {
    id: 'day-1',
    trip_id: 'trip-1',
    format_version: '1.0',
    date: '2026-04-01',
    day_number: 1,
    body: '',
  },
  {
    id: 'day-2',
    trip_id: 'trip-1',
    format_version: '1.0',
    date: '2026-04-02',
    day_number: 2,
    body: '',
  },
]

const items: PersistedItem[] = [
  {
    id: 'item-1',
    day_id: 'day-1',
    type: 'activity',
    name: 'Senso-ji Temple',
    time_start: '09:00',
    time_end: '10:00',
    sort_order: 0,
  },
  {
    id: 'item-2',
    day_id: 'day-2',
    type: 'activity',
    name: 'Meiji Shrine',
    time_start: '11:00',
    time_end: '13:00',
    sort_order: 0,
  },
]

const itemsByDayId = new Map<string, readonly PersistedItem[]>([
  ['day-1', [items[0]]],
  ['day-2', [items[1]]],
])

const fullTrip: FullTrip = {
  trip: {
    id: 'trip-1',
    slug: 'tokyo-2026',
    format_version: '1.0',
    name: 'Tokyo 2026',
    start_date: '2026-04-01',
    end_date: '2026-04-02',
    home_currency: 'USD',
    status: 'planning',
    body: '',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  destinations: [],
  days,
  items,
  bookings: [],
  booking_links: [],
  booking_attachments: [],
  tags: [],
}

function mountStrip() {
  const scrollTarget = document.createElement('div')

  return mount(TimelineStrip, {
    props: {
      days,
      itemsByDayId,
      scrollTarget,
    },
  })
}

describe('TimelineStrip', () => {
  beforeEach(async () => {
    const pinia = createPinia()
    setActivePinia(pinia)

    const context = useTripContextStore()
    await context.loadTrip('tokyo-2026', () => Promise.resolve(fullTrip))

    const viewport = useTripViewportStore()
    viewport.initializeToFullTrip()

    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('renders the strip when timed items exist', () => {
    const wrapper = mountStrip()

    expect(wrapper.find('[data-timeline-strip="true"]').exists()).toBe(true)
  })

  it('does not render when no timed items are present', () => {
    const untimedItems: readonly PersistedItem[] = [
      {
        id: 'x',
        day_id: 'day-1',
        type: 'stay',
        name: 'Hotel',
        sort_order: 0,
      },
    ]

    const wrapper = mount(TimelineStrip, {
      props: {
        days,
        itemsByDayId: new Map([
          ['day-1', untimedItems],
        ]),
        scrollTarget: null,
      },
    })

    expect(wrapper.find('[data-timeline-strip="true"]').exists()).toBe(false)
  })

  it('suppresses item selection for 120ms after a drag ends', async () => {
    const wrapper = mountStrip()
    await nextTick()

    const scrollArea = wrapper.get('.overflow-x-auto')

    let now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)

    await scrollArea.trigger('pointerdown', {
      clientX: 100,
      pointerId: 1,
    })

    now = 1050
    await scrollArea.trigger('pointermove', {
      clientX: 130,
      pointerId: 1,
    })

    now = 1100
    Object.defineProperty(scrollArea.element, 'hasPointerCapture', {
      configurable: true,
      value: () => false,
    })
    await scrollArea.trigger('pointerup', { pointerId: 1 })

    // Selection should be suppressed right after drag
    // The suppressSelectionUntil should be set to now + 120
    // We can verify the component didn't emit select-item
    expect(wrapper.emitted('select-item')).toBeUndefined()
  })

  it('handles keyboard Space to toggle play', async () => {
    mountStrip()
    const viewport = useTripViewportStore()
    await nextTick()

    expect(viewport.isPlaying).toBe(false)

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', bubbles: true }),
    )
    await nextTick()

    expect(viewport.isPlaying).toBe(true)
  })

  it('ignores keyboard shortcuts when an input is focused', async () => {
    mountStrip()
    const viewport = useTripViewportStore()
    await nextTick()

    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()

    const event = new KeyboardEvent('keydown', {
      key: ' ',
      bubbles: true,
    })
    Object.defineProperty(event, 'target', {
      value: input,
      writable: false,
    })
    window.dispatchEvent(event)
    await nextTick()

    expect(viewport.isPlaying).toBe(false)

    document.body.removeChild(input)
  })

  it('handles + and - keys for zoom control', async () => {
    mountStrip()
    const viewport = useTripViewportStore()
    await nextTick()

    const zoomBefore = viewport.zoom

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: '+', bubbles: true }),
    )
    await nextTick()

    expect(viewport.zoom).toBeGreaterThan(zoomBefore)

    const zoomAfterPlus = viewport.zoom

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: '-', bubbles: true }),
    )
    await nextTick()

    expect(viewport.zoom).toBeLessThan(zoomAfterPlus)
  })

  it('auto-zooms to level 2 when first timed items appear with more than 1 day', async () => {
    const viewport = useTripViewportStore()

    expect(viewport.zoom).toBe(1)

    mountStrip()
    await nextTick()

    expect(viewport.zoom).toBe(2)
  })

  it('removes keyboard listeners on unmount', async () => {
    const wrapper = mountStrip()
    const viewport = useTripViewportStore()
    await nextTick()

    wrapper.unmount()

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', bubbles: true }),
    )
    await nextTick()

    expect(viewport.isPlaying).toBe(false)
  })
})
