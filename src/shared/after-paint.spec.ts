import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { afterPaint } from './after-paint'

const FRAME_MS = 16

describe('afterPaint', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
        'requestAnimationFrame',
        'cancelAnimationFrame',
      ],
    })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts the job after the second frame, not in it', () => {
    const order: string[] = []
    afterPaint(() => order.push('job'))
    requestAnimationFrame(() =>
      requestAnimationFrame(() => order.push('second frame')),
    )

    vi.advanceTimersByTime(FRAME_MS)
    expect(order).toEqual([])
    vi.advanceTimersByTime(2 * FRAME_MS)
    expect(order).toEqual(['second frame', 'job'])
  })

  it.each([
    ['before the first frame', 0],
    ['between the frames', FRAME_MS],
  ])('starts no job after a stop %s', (_when, waitMs) => {
    const job = vi.fn()
    const stop = afterPaint(job)
    vi.advanceTimersByTime(waitMs)

    stop()
    vi.advanceTimersByTime(10 * FRAME_MS)
    expect(job).not.toHaveBeenCalled()
  })

  it('starts no job after a stop in the second frame', () => {
    const job = vi.fn()
    const stop = afterPaint(job)
    // This callback runs after the one that sets the timer.
    requestAnimationFrame(() => requestAnimationFrame(stop))

    vi.advanceTimersByTime(10 * FRAME_MS)
    expect(job).not.toHaveBeenCalled()
  })
})
