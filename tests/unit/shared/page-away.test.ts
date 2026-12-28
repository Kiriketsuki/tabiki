import { afterEach, beforeEach, expect, it, vi } from 'vitest'

type PageAway = typeof import('@/shared/page-away')
let page: PageAway
let stopListening = () => undefined as void
const reload = vi.fn()

/** Safari says in `persisted` if it keeps the page in memory. */
const fire = (type: 'pagehide' | 'pageshow', persisted: boolean) =>
  window.dispatchEvent(
    Object.assign(new Event(type), { persisted }) as PageTransitionEvent,
  )

beforeEach(async () => {
  reload.mockReset()
  vi.stubGlobal('location', { reload })
  const listen = vi.spyOn(window, 'addEventListener')
  vi.resetModules()
  page = await import('@/shared/page-away')
  const added = listen.mock.calls.map(
    ([type, run]) => [type, run] as [string, EventListener],
  )
  listen.mockRestore()
  stopListening = () =>
    added.forEach(([type, run]) => window.removeEventListener(type, run))
})

afterEach(() => {
  stopListening()
  vi.unstubAllGlobals()
})

it('gives everything back at once when the browser keeps the page', () => {
  const run = vi.fn(() => expect(page.isPageAway()).toBe(true))
  page.onPageAway(run)
  fire('pagehide', true)
  expect(run).toHaveBeenCalledOnce()
  expect(reload).not.toHaveBeenCalled()
})

it('loads anew when the person comes back', () => {
  fire('pagehide', true)
  fire('pageshow', true)
  expect(reload).toHaveBeenCalledOnce()
})

it('does nothing for the first show or for a page that the browser drops', () => {
  const run = vi.fn()
  page.onPageAway(run)
  fire('pageshow', false)
  fire('pagehide', false)
  expect(run).not.toHaveBeenCalled()
  expect(page.isPageAway()).toBe(false)
  expect(reload).not.toHaveBeenCalled()
})

it('forgets a listener that is done', () => {
  const run = vi.fn()
  page.onPageAway(run)()
  fire('pagehide', true)
  expect(run).not.toHaveBeenCalled()
})
