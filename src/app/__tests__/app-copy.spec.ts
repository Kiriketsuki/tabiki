import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { stubLocalStorage } from '@test/helpers/fake-local-storage'

/** A worker that saves the app when the test says so. */
function slowWorker() {
  let finish: () => void = () => undefined
  const ready = new Promise<void>((resolve) => (finish = resolve))
  return { worker: { ready } as unknown as ServiceWorkerContainer, finish }
}
/** A new module, as after a restart of the app. The storage stays. */
async function start() {
  vi.resetModules()
  return import('@/app/app-copy')
}

beforeEach(() => {
  stubLocalStorage()
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('says nothing before the app is saved, and then one line for ten seconds', async () => {
  const app = await start()
  const { worker, finish } = slowWorker()
  void app.watchAppCopy(worker)
  await vi.advanceTimersByTimeAsync(60_000)
  expect(app.appCopy.value).toBe('saving')
  expect(app.appCopyIsNew.value).toBe(false)

  finish()
  await flushPromises()
  expect(app.appCopy.value).toBe('saved')
  expect(app.appCopyIsNew.value).toBe(true)
  await vi.advanceTimersByTimeAsync(10_000)
  expect(app.appCopyIsNew.value).toBe(false)
})

it('shows the line only once on a device', async () => {
  for (const isFirst of [true, false]) {
    const app = await start()
    const { worker, finish } = slowWorker()
    finish()
    await app.watchAppCopy(worker)
    expect(app.appCopyIsNew.value).toBe(isFirst)
    expect(app.appCopy.value).toBe('saved')
  }
})

it('never repeats the line when the browser refuses the storage', async () => {
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new DOMException('Refused', 'SecurityError')
    },
  })
  const app = await start()
  const { worker, finish } = slowWorker()
  finish()
  await app.watchAppCopy(worker)
  expect(app.appCopy.value).toBe('saved')
  expect(app.appCopyIsNew.value).toBe(false)
})

it('knows a browser that keeps no copy', async () => {
  const app = await start()
  await app.watchAppCopy(undefined)
  expect(app.appCopy.value).toBe('none')
})
