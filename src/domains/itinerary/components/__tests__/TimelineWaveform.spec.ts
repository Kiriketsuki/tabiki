import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import TimelineWaveform from '@/domains/itinerary/components/TimelineWaveform.vue'
import { buildWaveformModel } from '@/domains/itinerary/composables/use-waveform-path'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'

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

const itemsByDayId: ReadonlyMap<string, readonly PersistedItem[]> = new Map([
  [
    'day-1',
    [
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
        day_id: 'day-1',
        type: 'meal',
        name: 'Lunch',
        time_start: '12:00',
        time_end: '13:00',
        sort_order: 1,
      },
    ],
  ],
  [
    'day-2',
    [
      {
        id: 'item-3',
        day_id: 'day-2',
        type: 'activity',
        name: 'Meiji Shrine',
        time_start: '11:00',
        time_end: '13:00',
        sort_order: 0,
      },
      {
        id: 'item-4',
        day_id: 'day-2',
        type: 'activity',
        name: 'Harajuku Walk',
        time_start: '12:00',
        time_end: '14:00',
        sort_order: 1,
      },
    ],
  ],
])

describe('TimelineWaveform', () => {
  it('renders tick marks and overlap zones from the waveform model', () => {
    const model = buildWaveformModel({
      days,
      itemsByDayId,
      width: 720,
      height: 76,
    })

    const wrapper = mount(TimelineWaveform, {
      props: {
        model,
        playheadMs: model.ticks[0].startMs,
      },
    })

    expect(wrapper.findAll('[data-waveform-tick="true"]')).toHaveLength(
      model.ticks.length,
    )
    expect(wrapper.findAll('[data-overlap-zone="true"]')).toHaveLength(
      model.overlapZones.length,
    )
  })

  it('emits the nearest item when the user clicks close to a tick', async () => {
    const model = buildWaveformModel({
      days,
      itemsByDayId,
      width: 720,
      height: 76,
    })

    const wrapper = mount(TimelineWaveform, {
      props: {
        model,
        playheadMs: model.ticks[0].startMs,
      },
    })

    const svg = wrapper.get('[data-timeline-waveform="true"]')
    Object.defineProperty(svg.element, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        left: 0,
        top: 0,
        width: model.width,
        height: model.height,
        right: model.width,
        bottom: model.height,
      }),
    })

    await svg.trigger('click', {
      clientX: model.ticks[0].x + 4,
      clientY: 20,
    })

    expect(wrapper.emitted('select-item')?.[0]?.[0]).toMatchObject({
      id: 'item-1',
      name: 'Senso-ji Temple',
    })
  })

  it('calls preventDefault on touchend normal-tap path to suppress click synthesis', async () => {
    const model = buildWaveformModel({
      days,
      itemsByDayId,
      width: 720,
      height: 76,
    })

    const wrapper = mount(TimelineWaveform, {
      props: {
        model,
        playheadMs: model.ticks[0].startMs,
      },
    })

    const svg = wrapper.get('[data-timeline-waveform="true"]')
    Object.defineProperty(svg.element, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        left: 0,
        top: 0,
        width: model.width,
        height: model.height,
        right: model.width,
        bottom: model.height,
      }),
    })

    const tickX = model.ticks[0].x + 4

    // touchstart
    await svg.trigger('touchstart', {
      touches: [{ clientX: tickX, clientY: 20 }],
    })

    // touchend — use trigger which returns the event
    let preventDefaultCalled = false
    const touchEndEvent = new Event('touchend', {
      bubbles: true,
      cancelable: true,
    })
    Object.defineProperty(touchEndEvent, 'changedTouches', {
      value: [{ clientX: tickX, clientY: 20 }],
    })
    Object.defineProperty(touchEndEvent, 'touches', { value: [] })
    const origPD = touchEndEvent.preventDefault.bind(touchEndEvent)
    touchEndEvent.preventDefault = () => {
      preventDefaultCalled = true
      origPD()
    }
    svg.element.dispatchEvent(touchEndEvent)
    await wrapper.vm.$nextTick()

    // Should emit select-item from touchend path
    expect(wrapper.emitted('select-item')?.length).toBe(1)
    expect(wrapper.emitted('select-item')?.[0]?.[0]).toMatchObject({
      id: 'item-1',
    })

    // preventDefault MUST be called to suppress browser click synthesis
    expect(preventDefaultCalled).toBe(true)
  })

  it('cancels long-press timer when touch moves beyond threshold', async () => {
    vi.useFakeTimers()

    const model = buildWaveformModel({
      days,
      itemsByDayId,
      width: 720,
      height: 76,
    })

    const wrapper = mount(TimelineWaveform, {
      props: {
        model,
        playheadMs: model.ticks[0].startMs,
      },
    })

    const svg = wrapper.get('[data-timeline-waveform="true"]')
    Object.defineProperty(svg.element, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        left: 0,
        top: 0,
        width: model.width,
        height: model.height,
        right: model.width,
        bottom: model.height,
      }),
    })

    const tickX = model.ticks[0].x + 4

    // Start touch near a tick
    await svg.trigger('touchstart', {
      touches: [{ clientX: tickX, clientY: 20 }],
    })

    // Move finger beyond 8px threshold
    await svg.trigger('touchmove', {
      touches: [{ clientX: tickX + 20, clientY: 20 }],
    })

    // Advance past the 400ms long-press timer
    vi.advanceTimersByTime(500)
    await wrapper.vm.$nextTick()

    // hover-item should NOT have been emitted (timer was cancelled by touchmove)
    expect(wrapper.emitted('hover-item')).toBeUndefined()

    vi.useRealTimers()
  })

  it('emits hover payloads for the nearest tick while moving across the waveform', async () => {
    const model = buildWaveformModel({
      days,
      itemsByDayId,
      width: 720,
      height: 76,
    })

    const wrapper = mount(TimelineWaveform, {
      props: {
        model,
        playheadMs: model.ticks[0].startMs,
      },
    })

    const svg = wrapper.get('[data-timeline-waveform="true"]')
    Object.defineProperty(svg.element, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        left: 0,
        top: 0,
        width: model.width,
        height: model.height,
        right: model.width,
        bottom: model.height,
      }),
    })

    await svg.trigger('mousemove', {
      clientX: model.ticks[2].x,
      clientY: 16,
    })

    const hoverPayload = wrapper.emitted('hover-item')?.[0]?.[0] as
      | { tick: { item: { name: string } } }
      | undefined

    expect(hoverPayload?.tick.item.name).toBe('Meiji Shrine')
  })
})
