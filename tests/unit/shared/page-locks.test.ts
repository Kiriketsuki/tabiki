// @vitest-environment node
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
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

it('keeps no result in memory after the work ends', async () => {
  // The flag gives this test the garbage collector of V8.
  setFlagsFromString('--expose-gc')
  const collect = runInNewContext('gc') as () => void
  const results: WeakRef<Uint8Array>[] = []
  const work = async () => {
    const result = await page.requestLock('a', {}, () => new Uint8Array(1000))
    results.push(new WeakRef(result))
  }
  for (let turn = 0; turn < 20; turn += 1) await work()
  for (let turn = 0; turn < 3; turn += 1) {
    // A result stays at least until the end of the task that used it.
    await new Promise((resolve) => setTimeout(resolve, 20))
    collect()
  }
  expect(results.filter((result) => result.deref())).toHaveLength(0)
})
