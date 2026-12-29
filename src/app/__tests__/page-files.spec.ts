import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { loadPagesEarly, pageState, watchPageFiles } from '../page-files'

const untilPageStays = vi.hoisted(() => vi.fn(() => Promise.resolve()))
vi.mock('../leaving', () => ({ untilPageStays }))

const HOME = { template: '<p>home</p>' }

function missingFile(): Promise<never> {
  // The build reports each missing file with this event before it throws.
  const error = new Error('Failed to fetch dynamically imported module')
  window.dispatchEvent(
    Object.assign(new Event('vite:preloadError'), { payload: error }),
  )
  return Promise.reject(error)
}

function routerWith(page: () => Promise<typeof HOME>): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: HOME },
      { path: '/import', component: page },
    ],
  })
}

async function start(router: Router): Promise<ReturnType<typeof vi.fn>> {
  const load = vi.fn()
  watchPageFiles(router, load)
  await router.push('/')
  return load
}

const open = (router: Router): Promise<unknown> =>
  router.push('/import').catch(() => undefined)

describe('page files', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 200 }))),
    )
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('loads a missing page again, but only once', async () => {
    const router = routerWith(missingFile)
    const load = await start(router)

    await open(router)
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1))

    await open(router)
    await vi.waitFor(() => expect(pageState.value).toBe('missing'))
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('lets a reload of the person finish, and acts only if the page stays', async () => {
    let stay: () => void = () => undefined
    untilPageStays.mockReturnValueOnce(
      new Promise<void>((resolve) => (stay = resolve)),
    )
    const router = routerWith(missingFile)
    const load = await start(router)

    await open(router)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(load).not.toHaveBeenCalled()

    stay()
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1))
  })

  it.each([
    ['the server gives no answer', () => Promise.reject(new Error('offline'))],
    [
      'the server has no such page',
      () => Promise.resolve(new Response(null, { status: 503 })),
    ],
  ])('keeps the app open when %s', async (_case, answer) => {
    vi.stubGlobal('fetch', vi.fn(answer))
    const router = routerWith(missingFile)
    const load = await start(router)

    await open(router)
    await vi.waitFor(() => expect(pageState.value).toBe('missing'))
    expect(load).not.toHaveBeenCalled()
  })

  it('does not load again when the storage of the browser is closed', async () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new DOMException('denied', 'SecurityError')
      },
    })
    const router = routerWith(missingFile)
    const load = await start(router)

    await open(router)
    await vi.waitFor(() => expect(pageState.value).toBe('missing'))
    expect(load).not.toHaveBeenCalled()
  })

  it('does not load again after an error in the code of a page', async () => {
    const router = routerWith(() => Promise.reject(new Error('a fault')))
    const load = await start(router)

    await open(router)
    await Promise.resolve()
    expect(load).not.toHaveBeenCalled()
    expect(pageState.value).toBe('ready')
  })

  it('takes the message away when a page opens', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    )
    const router = routerWith(missingFile)
    await start(router)
    await open(router)
    await vi.waitFor(() => expect(pageState.value).toBe('missing'))

    await router.push('/?again')
    expect(pageState.value).toBe('ready')
  })

  it('loads each page file soon after the start', async () => {
    vi.useFakeTimers()
    const page = vi.fn(() => Promise.resolve(HOME))
    loadPagesEarly(routerWith(page))
    expect(page).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(2_000)
    expect(page).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['the trip page is there', 0],
    ['the trip page did not come in ten seconds', 10_000],
  ])('loads the other pages after the cover when %s', async (_name, pause) => {
    vi.useFakeTimers()
    let finish = () => {}
    const trip = vi.fn(
      () =>
        new Promise<typeof HOME>((resolve) => {
          finish = () => resolve(HOME)
        }),
    )
    const settings = vi.fn(() => Promise.resolve(HOME))
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/s', name: 'open-link', component: HOME },
        { path: '/settings', component: settings },
        { path: '/trips/:slug', name: 'trip-detail', component: trip },
      ],
    })
    await router.push('/s')
    loadPagesEarly(router)
    expect(trip).toHaveBeenCalledTimes(1)
    // The other pages would share the line with the trip page.
    await vi.advanceTimersByTimeAsync(9_999)
    expect(settings).not.toHaveBeenCalled()
    if (pause) await vi.advanceTimersByTimeAsync(1)
    else finish()
    await vi.advanceTimersByTimeAsync(0)
    expect(settings).toHaveBeenCalledTimes(1)
  })

  it('skips planner-only pages when the device has no planner marker', async () => {
    vi.useFakeTimers()
    const planner = await import('@/shared/planner-files')
    const marker = vi
      .spyOn(planner, 'hasPlannerMarker')
      .mockResolvedValue(false)
    try {
      const settings = vi.fn(() => Promise.resolve(HOME))
      const importPage = vi.fn(() => Promise.resolve(HOME))
      const sharePage = vi.fn(() => Promise.resolve(HOME))
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [
          { path: '/', name: 'trips', component: HOME },
          { path: '/settings', name: 'settings', component: settings },
          { path: '/import', name: 'import', component: importPage },
          { path: '/trips/:slug/share', name: 'share', component: sharePage },
        ],
      })
      await router.push('/')
      loadPagesEarly(router)

      await vi.advanceTimersByTimeAsync(2_000)
      expect(settings).toHaveBeenCalledTimes(1)
      expect(importPage).not.toHaveBeenCalled()
      expect(sharePage).not.toHaveBeenCalled()
    } finally {
      marker.mockRestore()
    }
  })
})
