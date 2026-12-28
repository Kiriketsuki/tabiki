import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('pdfjs-dist/legacy/build/pdf.min.mjs?url', () => ({
  default: '/assets/pdf.min-a.mjs',
}))
vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url', () => ({
  default: '/assets/pdf.worker.min-b.mjs',
}))

const kept = new Map<string, Response>()
const fetchFile = vi.fn()
const signal = { onLine: true }

const code = () => new Response('export const version = 1')
const load = () => import('@/domains/booking/services/pdf-viewer')

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.stubEnv('DEV', false)
  kept.clear()
  signal.onLine = true
  fetchFile.mockReset().mockImplementation(() => Promise.resolve(code()))
  vi.stubGlobal('fetch', fetchFile)
  vi.stubGlobal('navigator', signal)
  vi.stubGlobal('caches', {
    open: () =>
      Promise.resolve({
        match: (key: string) => Promise.resolve(kept.get(key)),
        put: (key: string, answer: Response) => {
          kept.set(key, answer)
          return Promise.resolve()
        },
      }),
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('the PDF viewer of the phone', () => {
  it('loads once, also for many files at the same moment', async () => {
    const { hasViewer, keepViewer } = await load()
    expect(await hasViewer()).toBe(false)
    expect(await Promise.all([keepViewer(), keepViewer()])).toEqual([
      true,
      true,
    ])
    expect(await keepViewer()).toBe(true)
    expect(fetchFile).toHaveBeenCalledTimes(2)
    expect(await hasViewer()).toBe(true)
  })

  it('tells a new version that already installs or waits', async () => {
    const installing = { postMessage: vi.fn() }
    const waiting = { postMessage: vi.fn() }
    vi.stubGlobal('navigator', {
      onLine: true,
      serviceWorker: {
        getRegistration: () => Promise.resolve({ installing, waiting }),
      },
    })
    const { keepViewer } = await load()
    await keepViewer()
    for (const { postMessage } of [installing, waiting]) {
      expect(postMessage).toHaveBeenCalledWith({ type: 'KEEP_PDF_VIEWER' })
    }
  })

  it('tries again while the phone has a signal', async () => {
    const { keepViewer } = await load()
    fetchFile.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const result = keepViewer()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(await result).toBe(true)
  })

  it('says at once that it is missing without a signal', async () => {
    const { ViewerMissingError, hasViewer, keepViewer } = await load()
    signal.onLine = false
    fetchFile.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(keepViewer()).rejects.toBeInstanceOf(ViewerMissingError)
    expect(fetchFile).toHaveBeenCalledTimes(2)
    expect(await hasViewer()).toBe(false)

    signal.onLine = true
    fetchFile.mockImplementation(() => Promise.resolve(code()))
    expect(await keepViewer()).toBe(true)
  })

  it.each([
    ['a web page', () => new Response('<!doctype html><title>Tabiki')],
    ['a missing file', () => new Response(null, { status: 404 })],
  ])('never keeps %s', async (_, answer) => {
    const { ViewerMissingError, keepViewer } = await load()
    fetchFile.mockImplementation(() => Promise.resolve(answer()))
    const result =
      expect(keepViewer()).rejects.toBeInstanceOf(ViewerMissingError)
    await vi.advanceTimersByTimeAsync(10_000)
    await result
    expect(kept.size).toBe(0)
  })

  it('tells when the phone cannot keep it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.stubGlobal('caches', { open: () => Promise.reject(new Error('full')) })
    const { keepViewer } = await load()
    expect(await keepViewer()).toBe(false)
  })
})
