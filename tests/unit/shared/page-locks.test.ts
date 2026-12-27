// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'

// Node has the same locks as a browser, and jsdom has none.
let page: typeof import('@/shared/page-away')

beforeEach(async () => {
  vi.resetModules()
  page = await import('@/shared/page-away')
})

it('gives its lock to the next page, and its own work never ends', async () => {
  const answered = vi.fn()
  const waited = vi.fn()
  let hold: () => void = () => undefined
  const held = new Promise<void>((resolve) => (hold = resolve))
  void page
    .requestLock('test-lock', {}, () => {
      hold()
      return page.never()
    })
    .then(answered, answered)
  await held
  void page.requestLock('test-lock', {}, () => 'late').then(waited, waited)

  page.leavePage()
  // This is the next page. Its lock has nothing to do with the page above.
  expect(await navigator.locks.request('test-lock', () => 'next')).toBe('next')
  expect(answered).not.toHaveBeenCalled()
  expect(waited).not.toHaveBeenCalled()
})

it('passes the result and the error of normal work on', async () => {
  expect(await page.requestLock('a', {}, () => 3)).toBe(3)
  const free = await page.requestLock(
    'a',
    { ifAvailable: true },
    (lock) => !!lock,
  )
  expect(free).toBe(true)
  await expect(
    page.requestLock('a', {}, () => Promise.reject(new Error('full'))),
  ).rejects.toThrow('full')
})
