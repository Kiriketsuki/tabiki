import { readonly, ref } from 'vue'
import type { RouteRecordNormalized, Router } from 'vue-router'
import { logger } from '@/shared/logger'
import { measure } from '@/shared/measure' // @measure
import { hasPlannerMarker } from '@/shared/planner-files'
import { untilPageStays } from './leaving'

// Each page of the app has its own file. A new version of Tabiki removes the files
// of the old version from the server, and an open app then asks for a file that is
// gone. Nothing here may fail in silence, because a tap must always do something.

type PageState = 'ready' | 'slow' | 'missing'

const TRIED_KEY = 'tabiki:page-load'
/** A second failure within this time shows that another load does not help. */
const TRIED_FOR_MS = 20_000
const SLOW_AFTER_MS = 400
const EARLY_AFTER_MS = 1_500
/** A trip page that never comes must not hold back the other pages. */
const TRIP_FIRST_MS = 10_000
const SERVER_ANSWER_MS = 8_000

const state = ref<PageState>('ready')
export const pageState = readonly(state)

let wanted = '/'

/** Loads the page that did not open again, with the newest files. */
export function loadWantedPage(): void {
  window.location.assign(wanted)
}

/** False if the last try for this address is fresh, or if no try can be stored. */
function isFirstTry(address: string): boolean {
  try {
    const [time, last] = (sessionStorage.getItem(TRIED_KEY) ?? '').split(' ')
    if (last === address && Date.now() - Number(time) < TRIED_FOR_MS) {
      return false
    }
    sessionStorage.setItem(TRIED_KEY, `${Date.now()} ${address}`)
    return true
  } catch {
    return false
  }
}

/** A load without an answer replaces the app with the error page of the browser. */
async function canLoad(address: string): Promise<boolean> {
  if (navigator.serviceWorker?.controller) return true
  if (!navigator.onLine) return false
  try {
    const answer = await fetch(address, {
      method: 'HEAD',
      cache: 'no-store',
      signal: AbortSignal.timeout(SERVER_ANSWER_MS),
    })
    return answer.ok
  } catch {
    return false
  }
}

/** Call this before `app.use(router)`, because that opens the first page. */
export function watchPageFiles(router: Router, load = loadWantedPage): void {
  const missingFiles = new WeakSet<object>()
  let slowTimer: ReturnType<typeof setTimeout> | undefined

  window.addEventListener('vite:preloadError', ({ payload }) => {
    missingFiles.add(payload)
  })

  router.beforeEach(() => {
    clearTimeout(slowTimer)
    slowTimer = setTimeout(() => (state.value = 'slow'), SLOW_AFTER_MS)
  })

  router.afterEach(() => {
    clearTimeout(slowTimer)
    state.value = 'ready'
  })

  router.onError(async (error: unknown, to) => {
    await untilPageStays()
    logger.error('[pages] a page did not open', error)
    if (typeof error !== 'object' || !error || !missingFiles.has(error)) {
      clearTimeout(slowTimer)
      state.value = 'ready'
      return
    }
    measure?.('page.missing')(true) // @measure
    wanted = router.resolve(to.fullPath).href
    if (isFirstTry(wanted) && (await canLoad(wanted))) {
      // The person can leave while the server answers.
      await untilPageStays()
      load()
      return
    }
    clearTimeout(slowTimer)
    state.value = 'missing'
  })
}

const PLANNER_ROUTES = new Set(['import', 'share'])

/**
 * Loads every page soon after the start. The app then keeps its pages when a new
 * version comes out or when the signal goes away. Planner-only pages stay unloaded
 * until the person creates an own trip or opens a planner tool.
 */
export function loadPagesEarly(router: Router): void {
  const load = ({ components }: RouteRecordNormalized): Promise<unknown> => {
    const page: unknown = components?.default
    if (typeof page !== 'function') return Promise.resolve()
    // A file that fails here gets its message when a person opens the page.
    return (page as () => Promise<unknown>)().catch(() => undefined)
  }
  const pages = router.getRoutes()
  const loadAllowed = () => {
    void hasPlannerMarker().then((includePlanner) => {
      const wantedPages = includePlanner
        ? pages
        : pages.filter((route) => !PLANNER_ROUTES.has(String(route.name)))
      void Promise.all(wantedPages.map(load))
    })
  }
  // A friend reads the cover of a shared trip, and the trip is the next page. The other
  // pages would only share a slow line with it.
  const next =
    router.currentRoute.value.name === 'open-link' &&
    pages.find(({ name }) => name === 'trip-detail')
  if (next) {
    const limit = new Promise((resolve) => setTimeout(resolve, TRIP_FIRST_MS))
    void Promise.race([load(next), limit]).then(loadAllowed)
  } else setTimeout(loadAllowed, EARLY_AFTER_MS)
}
