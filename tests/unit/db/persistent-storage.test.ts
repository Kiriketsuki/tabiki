import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Module = typeof import('@/shared/db/persistent-storage')

const FIREFOX =
  'Mozilla/5.0 (Android 16; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0'
const CHROME =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'

let persist: ReturnType<typeof vi.fn>
let kept: boolean

/** A new visit loads the module again. The local storage stays. */
async function visit(userAgent: string): Promise<Module> {
  vi.resetModules()
  vi.stubGlobal('navigator', {
    userAgent,
    storage: { persist, persisted: () => Promise.resolve(kept) },
  })
  return import('@/shared/db/persistent-storage')
}

beforeEach(() => {
  kept = false
  persist = vi.fn().mockResolvedValue(true)
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the start of a visit', () => {
  it('asks no question in Firefox', async () => {
    const { keepTripsAtStart } = await visit(FIREFOX)
    keepTripsAtStart()
    await Promise.resolve()
    expect(persist).not.toHaveBeenCalled()
  })

  it('asks the other browsers, because they show nothing', async () => {
    const { keepTripsAtStart } = await visit(CHROME)
    keepTripsAtStart()
    await vi.waitFor(() => expect(persist).toHaveBeenCalledOnce())
  })
})

describe('the question after a save', () => {
  it('comes once for each visit', async () => {
    const { askToKeepTrips } = await visit(FIREFOX)
    expect(await askToKeepTrips()).toBe(true)
    expect(await askToKeepTrips()).toBe(true)
    expect(persist).toHaveBeenCalledOnce()
  })

  it('does not come when the browser already keeps the trips', async () => {
    kept = true
    const { askToKeepTrips } = await visit(FIREFOX)
    expect(await askToKeepTrips()).toBe(true)
    expect(persist).not.toHaveBeenCalled()
  })

  it('does not come back after a "no", until the person asks in Settings', async () => {
    persist.mockResolvedValue(false)
    const first = await visit(FIREFOX)
    expect(await first.askToKeepTrips()).toBe(false)

    const second = await visit(FIREFOX)
    expect(await second.askToKeepTrips()).toBe(false)
    expect(persist).toHaveBeenCalledOnce()

    persist.mockResolvedValue(true)
    expect(await second.askAgainToKeepTrips()).toBe(true)
    expect(persist).toHaveBeenCalledTimes(2)
  })

  it('asks Chrome again at the next visit, because nobody said "no"', async () => {
    persist.mockResolvedValue(false)
    await (await visit(CHROME)).askToKeepTrips()
    await (await visit(CHROME)).askToKeepTrips()
    expect(persist).toHaveBeenCalledTimes(2)
  })

  it('gives false when the request fails or does not exist', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    persist.mockRejectedValue(new Error('no'))
    expect(await (await visit(FIREFOX)).askToKeepTrips()).toBe(false)

    const module = await visit(FIREFOX)
    vi.stubGlobal('navigator', { userAgent: FIREFOX })
    expect(module.canKeepTrips()).toBe(false)
    expect(await module.askToKeepTrips()).toBe(false)
  })
})
