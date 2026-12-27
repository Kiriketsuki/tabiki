import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestPersistentStorage } from '@/shared/db/persistent-storage'

function stubStorage(storage: unknown): void {
  vi.stubGlobal('navigator', { storage })
}

describe('requestPersistentStorage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('asks the browser to keep the data', async () => {
    const persist = vi.fn().mockResolvedValue(true)
    stubStorage({ persisted: vi.fn().mockResolvedValue(false), persist })

    await expect(requestPersistentStorage()).resolves.toBe(true)
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('does not ask again when the browser already keeps the data', async () => {
    const persist = vi.fn()
    stubStorage({ persisted: vi.fn().mockResolvedValue(true), persist })

    await expect(requestPersistentStorage()).resolves.toBe(true)
    expect(persist).not.toHaveBeenCalled()
  })

  it('returns false when the browser has no such feature', async () => {
    stubStorage(undefined)
    await expect(requestPersistentStorage()).resolves.toBe(false)
  })

  it('returns false when the request fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    stubStorage({
      persisted: vi.fn().mockResolvedValue(false),
      persist: vi.fn().mockRejectedValue(new Error('no')),
    })
    await expect(requestPersistentStorage()).resolves.toBe(false)
  })
})
