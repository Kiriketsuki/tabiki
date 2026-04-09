import { describe, expect, it } from 'vitest'
import {
  buildZoomLevels,
  calculateTrackWidth,
  scrollLeftFromWindowStart,
  windowStartFromScrollLeft,
} from '@/domains/itinerary/composables/use-timeline-zoom'

describe('useTimelineZoom helpers', () => {
  it('builds four discrete zoom levels when the trip supports detailed zoom', () => {
    expect(buildZoomLevels(5)).toEqual([1, 2, 3, 5])
    expect(buildZoomLevels(4)).toEqual([1, 2, 3, 4])
  })

  it('scales track width from the visible container width and zoom', () => {
    expect(calculateTrackWidth(320, 1)).toBe(320)
    expect(calculateTrackWidth(320, 2)).toBe(640)
    expect(calculateTrackWidth(320, 3.5)).toBe(1120)
  })

  it('maps scroll positions to viewport windows and back without drifting', () => {
    const tripStartMs = 1_000
    const tripDurationMs = 4_000
    const windowDurationMs = 2_000
    const maxScrollLeft = 300
    const targetWindowStart = 2_000

    const scrollLeft = scrollLeftFromWindowStart({
      windowStartMs: targetWindowStart,
      tripStartMs,
      tripDurationMs,
      windowDurationMs,
      maxScrollLeft,
    })

    const nextWindowStart = windowStartFromScrollLeft({
      scrollLeft,
      maxScrollLeft,
      tripStartMs,
      tripDurationMs,
      windowDurationMs,
    })

    expect(scrollLeft).toBe(150)
    expect(nextWindowStart).toBe(targetWindowStart)
  })

  it('pins the window to the trip start when there is no horizontal overflow', () => {
    expect(
      windowStartFromScrollLeft({
        scrollLeft: 140,
        maxScrollLeft: 0,
        tripStartMs: 5_000,
        tripDurationMs: 10_000,
        windowDurationMs: 10_000,
      }),
    ).toBe(5_000)

    expect(
      scrollLeftFromWindowStart({
        windowStartMs: 7_000,
        tripStartMs: 5_000,
        tripDurationMs: 10_000,
        windowDurationMs: 10_000,
        maxScrollLeft: 0,
      }),
    ).toBe(0)
  })
})
