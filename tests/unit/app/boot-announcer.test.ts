import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { announceBoot } from '@/app/boot-announcer'

const status = () => document.querySelector('[data-boot-status]')!.textContent

describe('announceBoot', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    document.body.innerHTML = `
      <p class="boot__line">Opening.</p>
      <p class="boot__slow">  Slow.  </p>
      <p data-boot-status></p>`
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('says nothing before 300 ms', () => {
    announceBoot()
    vi.advanceTimersByTime(299)
    expect(status()).toBe('')
  })

  it('announces the opening line, then the slow line after 10 s', () => {
    announceBoot()
    vi.advanceTimersByTime(300)
    expect(status()).toBe('Opening.')
    vi.advanceTimersByTime(9_700)
    expect(status()).toBe('Slow.')
  })

  it('stays silent after a fast start', () => {
    const stop = announceBoot()
    vi.advanceTimersByTime(100)
    stop()
    vi.advanceTimersByTime(20_000)
    expect(status()).toBe('')
  })
})
