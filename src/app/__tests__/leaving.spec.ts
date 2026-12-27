import { afterEach, beforeEach, expect, it, vi } from 'vitest'

let untilPageStays: () => Promise<void>

beforeEach(async () => {
  vi.useFakeTimers()
  // Each test starts as a page that nobody left.
  vi.resetModules()
  ;({ untilPageStays } = await import('../leaving'))
})

afterEach(() => vi.useRealTimers())

function ask(): ReturnType<typeof vi.fn> {
  const answered = vi.fn()
  void untilPageStays().then(answered)
  return answered
}

const leave = () => window.dispatchEvent(new Event('beforeunload'))

it('answers at once in normal use', async () => {
  const answered = ask()
  await vi.advanceTimersByTimeAsync(0)
  expect(answered).toHaveBeenCalled()
})

it('waits while the page goes away, and answers if the page stays', async () => {
  leave()
  const answered = ask()
  await vi.advanceTimersByTimeAsync(2_900)
  expect(answered).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(200)
  expect(answered).toHaveBeenCalled()
})

it('waits again when the person leaves once more', async () => {
  leave()
  const answered = ask()
  await vi.advanceTimersByTimeAsync(2_000)
  leave()
  await vi.advanceTimersByTimeAsync(2_000)
  expect(answered).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1_100)
  expect(answered).toHaveBeenCalled()
})
