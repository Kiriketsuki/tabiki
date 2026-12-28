import { afterEach, beforeEach, expect, it, vi } from 'vitest'

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.stubEnv('PROD', true)
  sessionStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

async function browser({ waiting = false, windows = 1, online = true } = {}) {
  const app = await import('../app-update')
  const worker = { postMessage: vi.fn() }
  const registration = Object.assign(new EventTarget(), {
    waiting: waiting ? worker : null,
    installing: null as object | null,
    active: { postMessage: vi.fn() } as object | null,
    update: vi.fn().mockResolvedValue(undefined),
  })
  const serviceWorker = Object.assign(new EventTarget(), {
    controller: { postMessage: vi.fn() },
    getRegistration: () => Promise.resolve(registration),
  })
  const locks = {
    request: (_name: string, _options: unknown, hold: () => Promise<void>) =>
      hold(),
    query: () =>
      Promise.resolve({
        held: Array.from({ length: windows }, () => ({
          name: 'tabiki:window',
        })),
      }),
  }
  const nav = { serviceWorker, locks, onLine: online }
  const reload = vi.fn()
  vi.stubGlobal('navigator', nav)
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal(
    'document',
    Object.assign(new EventTarget(), {
      visibilityState: 'visible',
      readyState: 'complete',
      querySelector: () => ({ src: 'https://tabiki.test/assets/index-1.js' }),
    }),
  )
  vi.stubGlobal('location', { reload })
  const takeControl = () => {
    registration.waiting = null
    serviceWorker.controller = worker
    serviceWorker.dispatchEvent(new Event('controllerchange'))
  }
  return { app, nav, registration, worker, reload, takeControl }
}

async function firstVisit() {
  const { app, nav, registration } = await browser()
  const register = vi.fn().mockResolvedValue(registration)
  Object.assign(nav.serviceWorker, {
    register,
    controller: null,
    getRegistration: () => Promise.resolve(undefined),
  })
  return { app, nav, register }
}

it('installs the first copy even when the tab opens in the background', async () => {
  const { app, nav, register } = await firstVisit()
  Object.assign(document, {
    visibilityState: 'hidden',
    readyState: 'interactive',
  })
  expect(await app.updateBeforeStartup()).toBe(false)
  expect(register).not.toHaveBeenCalled()
  Object.assign(document, { readyState: 'complete' })
  window.dispatchEvent(new Event('load'))
  expect(register).toHaveBeenCalledWith('/sw.js')
  nav.serviceWorker.controller = { postMessage: vi.fn() }
  nav.serviceWorker.dispatchEvent(new Event('controllerchange'))
  expect(app.updateReady.value).toBe(false)
})

it('installs immediately if the first page has already loaded', async () => {
  const { app, register } = await firstVisit()
  expect(await app.updateBeforeStartup()).toBe(false)
  expect(register).toHaveBeenCalledWith('/sw.js')
})

it('waits for both the first page and a signal before installing', async () => {
  const { app, nav, register } = await firstVisit()
  Object.assign(document, { readyState: 'interactive' })
  expect(await app.updateBeforeStartup()).toBe(false)
  window.dispatchEvent(new Event('online'))
  document.dispatchEvent(new Event('visibilitychange'))
  expect(register).not.toHaveBeenCalled()
  nav.onLine = false
  Object.assign(document, { readyState: 'complete' })
  window.dispatchEvent(new Event('load'))
  expect(register).not.toHaveBeenCalled()
  nav.onLine = true
  window.dispatchEvent(new Event('online'))
  expect(register).toHaveBeenCalledOnce()
})

it('starts a first installation again that broke off', async () => {
  const { app, nav, register } = await firstVisit()
  const broken = Object.assign(new EventTarget(), {
    installing: {} as object | null,
    waiting: null,
    active: null as object | null,
    update: vi.fn(),
  })
  register.mockResolvedValue(broken)
  expect(await app.updateBeforeStartup()).toBe(false)
  await vi.advanceTimersByTimeAsync(0)
  expect(register).toHaveBeenCalledOnce()

  // The installation still runs.
  app.finishAppCopy()
  window.dispatchEvent(new Event('online'))
  expect(register).toHaveBeenCalledOnce()

  broken.installing = null
  nav.onLine = false
  app.finishAppCopy()
  expect(register).toHaveBeenCalledOnce()
  nav.onLine = true
  window.dispatchEvent(new Event('online'))
  expect(register).toHaveBeenCalledTimes(2)
  app.finishAppCopy()
  expect(register).toHaveBeenCalledTimes(3)

  broken.active = {}
  app.finishAppCopy()
  expect(register).toHaveBeenCalledTimes(3)
})

it('checks on return once in 15 minutes and never while offline', async () => {
  const { app, nav, registration } = await browser()
  expect(await app.updateBeforeStartup()).toBe(false)
  const resume = () => document.dispatchEvent(new Event('visibilitychange'))
  resume()
  vi.advanceTimersByTime(899_999)
  resume()
  expect(registration.update).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(1)
  nav.onLine = false
  resume()
  expect(registration.update).toHaveBeenCalledTimes(1)
  nav.onLine = true
  resume()
  expect(registration.update).toHaveBeenCalledTimes(2)
})

it('asks the worker once after each start to delete the old files', async () => {
  const { app, nav } = await browser()
  const { postMessage } = nav.serviceWorker.controller
  await app.updateBeforeStartup()
  await vi.advanceTimersByTimeAsync(4_999)
  expect(postMessage).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(postMessage.mock.calls).toEqual([
    [{ type: 'CLEAN_OLD_FILES', entry: '/assets/index-1.js' }],
  ])
})

it('says that a new version does not fit until it is there', async () => {
  const { app, nav, registration, worker } = await browser()
  const tell = () =>
    nav.serviceWorker.dispatchEvent(
      new MessageEvent('message', { data: { type: 'VERSION_DOES_NOT_FIT' } }),
    )
  await app.updateBeforeStartup()
  nav.serviceWorker.dispatchEvent(new MessageEvent('message', { data: null }))
  expect(app.updateDoesNotFit.value).toBe(false)
  tell()
  expect(app.updateDoesNotFit.value).toBe(true)

  // The person made space, and the next try works.
  const installing = new EventTarget()
  registration.installing = installing
  registration.dispatchEvent(new Event('updatefound'))
  expect(app.updateDoesNotFit.value).toBe(true)
  Object.assign(registration, { installing: null, waiting: worker })
  installing.dispatchEvent(new Event('statechange'))
  expect(app.updateDoesNotFit.value).toBe(false)
  expect(app.updateReady.value).toBe(true)
})

it('says nothing about space on a first visit', async () => {
  const { app, nav } = await firstVisit()
  await app.updateBeforeStartup()
  nav.serviceWorker.dispatchEvent(
    new MessageEvent('message', { data: { type: 'VERSION_DOES_NOT_FIT' } }),
  )
  expect(app.updateDoesNotFit.value).toBe(false)
})

it('starts offline without activating a waiting version', async () => {
  const { app, worker } = await browser({ waiting: true, online: false })
  expect(await app.updateBeforeStartup()).toBe(false)
  expect(worker.postMessage).not.toHaveBeenCalled()
  expect(app.updateReady.value).toBe(false)
})

it('stops waiting at three seconds and never reloads on a late claim', async () => {
  const { app, reload, takeControl, worker } = await browser({ waiting: true })
  const result = app.updateBeforeStartup()
  await vi.advanceTimersByTimeAsync(3000)
  expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
  expect(await result).toBe(false)
  takeControl()
  expect(reload).not.toHaveBeenCalled()
  expect(app.updateReady.value).toBe(true)
})

it('offers the button after one automatic reload even if a worker still waits', async () => {
  const { app, worker, reload, takeControl, registration } = await browser({
    waiting: true,
  })
  worker.postMessage.mockImplementationOnce(takeControl)
  expect(await app.updateBeforeStartup()).toBe(true)
  registration.waiting = worker
  expect(await app.updateBeforeStartup()).toBe(false)
  expect(worker.postMessage).toHaveBeenCalledOnce()
  expect(reload).toHaveBeenCalledOnce()
  expect(app.updateReady.value).toBe(true)
})

it('lets the other window decide when to use a new controller', async () => {
  const { app, worker, reload, takeControl } = await browser({
    waiting: true,
    windows: 2,
  })
  expect(await app.updateBeforeStartup()).toBe(false)
  expect(worker.postMessage).not.toHaveBeenCalled()
  takeControl()
  expect(reload).not.toHaveBeenCalled()
  expect(app.updateReady.value).toBe(true)
  await app.updateApp()
  expect(reload).toHaveBeenCalledOnce()
})
