import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFollowedChanges } from '@/domains/sharing/followed-changes'
import { keepFollowing } from '@/domains/sharing/keep-following'
import type {
  CheckResult,
  OpenService,
} from '@/domains/sharing/services/open-service'

const FIVE_MINUTES = 5 * 60_000

describe('keepFollowing', () => {
  const check = vi.fn<(tripId: string) => Promise<CheckResult>>()
  const opener = {
    check,
    findAll: () => Promise.resolve([{ tripId: 'a' }, { tripId: 'b' }]),
  } as unknown as OpenService
  let stop = () => {}
  const show = (state: DocumentVisibilityState) => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
    document.dispatchEvent(new Event('visibilitychange'))
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.stubGlobal('localStorage', {})
    vi.useFakeTimers()
    check.mockReset().mockResolvedValue({ kind: 'same' })
  })
  afterEach(() => {
    stop()
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    window.history.replaceState(null, '', '/')
  })

  it('checks at the start, at the return, with the signal and each five minutes', async () => {
    stop = keepFollowing(opener)
    await vi.advanceTimersByTimeAsync(0)
    expect(check.mock.calls).toEqual([['a'], ['b']])
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(check).toHaveBeenCalledTimes(4)
    show('hidden')
    await vi.advanceTimersByTimeAsync(3 * FIVE_MINUTES)
    expect(check).toHaveBeenCalledTimes(4)
    show('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(check).toHaveBeenCalledTimes(6)
    await vi.advanceTimersByTimeAsync(FIVE_MINUTES)
    expect(check).toHaveBeenCalledTimes(8)
  })

  it('asks for nothing on the page of a link', async () => {
    window.history.replaceState(null, '', '/s#secret')
    stop = keepFollowing(opener)
    await vi.advanceTimersByTimeAsync(FIVE_MINUTES)
    expect(check).not.toHaveBeenCalled()
  })

  it('tells a page about each change of a trip, until the page closes', async () => {
    const heard: string[] = []
    const page = mount({
      template: '<i />',
      setup() {
        useFollowedChanges((tripId, change) => {
          heard.push(`${tripId} ${change}`)
        })
      },
    })
    check
      .mockResolvedValueOnce({ kind: 'updated' })
      .mockResolvedValueOnce({ kind: 'stopped' })
      .mockResolvedValueOnce({ kind: 'removed' })
    stop = keepFollowing(opener)
    await vi.advanceTimersByTimeAsync(0)
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(heard).toEqual(['a updated', 'b stopped', 'a removed'])
    page.unmount()
    check.mockResolvedValue({ kind: 'updated' })
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(heard).toHaveLength(3)
  })
})
