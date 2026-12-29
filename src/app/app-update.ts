import { readonly, ref } from 'vue'
import { never, requestLock } from '@/shared/page-away'
import { isPhoneApp } from '@/shared/phone-app'
import { ensureWorkerPlannerFiles } from '@/shared/planner-files'

const WINDOW = 'tabiki:window'
const RELOADED = 'tabiki:update-reload'
const CHECK_INTERVAL = 15 * 60_000
const WAIT = 3_000
/** The first page of the app comes first. */
const CLEAN_AFTER = 5_000

const ready = ref(false)
const busy = ref(false)
const isTooLarge = ref(false)
export const updateReady = readonly(ready)
export const updating = readonly(busy)
/** The phone has no space for the new version, so the old one stays in use. */
export const updateDoesNotFit = readonly(isTooLarge)

let registration: ServiceWorkerRegistration | undefined
let changed = false
let lastCheck = -Infinity

// Hold a shared lock until the browser closes or replaces this document.
// Without locks we can still offer the button, but cannot prove we are alone.
function markWindow(): Promise<boolean> {
  if (!navigator.locks) return Promise.resolve(false)
  return new Promise((resolve) => {
    requestLock(WINDOW, { mode: 'shared' }, () => {
      resolve(true)
      return never<void>()
    }).catch(() => resolve(false))
  })
}

function refreshNotice() {
  ready.value = navigator.onLine && (changed || !!registration?.waiting)
  if (changed || registration?.waiting) isTooLarge.value = false
}

/** The offline worker says this when its installation finds no space. */
function onMessage({ data }: MessageEvent<{ type?: string } | null>) {
  // A first visit has no older version that stays.
  if (
    data?.type === 'VERSION_DOES_NOT_FIT' &&
    navigator.serviceWorker.controller
  )
    isTooLarge.value = true
}

function watchWorker() {
  const worker = registration?.installing
  worker?.addEventListener('statechange', refreshNotice)
  refreshNotice()
}

function watchRegistration(current: ServiceWorkerRegistration) {
  registration = current
  current.addEventListener('updatefound', watchWorker)
  watchWorker()
}

function register() {
  void navigator.serviceWorker
    .register('/sw.js')
    .then(watchRegistration)
    .catch(() => undefined)
}

/**
 * The first installation can break off, for example when the signal goes away. The
 * browser then forgets it, and an update of it does nothing. Only a new one helps. The
 * files that the phone already has stay, so it goes on where it stopped.
 */
function hasBrokenCopy(): boolean {
  if (!registration) return false
  const { installing, waiting, active } = registration
  return !installing && !waiting && !active
}

/** Starts a broken first installation again. Without one, it does nothing. */
export function finishAppCopy(): void {
  if (navigator.onLine && hasBrokenCopy()) register()
}

/**
 * The files of the version before stay through an update. The worker deletes them only
 * if this page runs its own version and no other window is open. So each start asks.
 */
function askToClean() {
  const start = document.querySelector<HTMLScriptElement>(
    'script[type="module"][src]',
  )
  if (!start) return
  navigator.serviceWorker.controller?.postMessage({
    type: 'CLEAN_OLD_FILES',
    entry: new URL(start.src).pathname,
  })
}

function onReturn() {
  if (document.visibilityState !== 'visible' || !navigator.onLine) return
  refreshNotice()
  if (hasBrokenCopy()) {
    register()
    return
  }
  if (registration?.waiting || registration?.installing || changed) return
  const now = Date.now()
  if (now - lastCheck < CHECK_INTERVAL) return
  lastCheck = now
  // The signal can disappear while the browser asks for the new worker.
  if (registration) void registration.update().catch(() => undefined)
  else register()
}

async function activate(worker: ServiceWorker): Promise<boolean> {
  if (!(await ensureWorkerPlannerFiles(worker))) return false
  const sw = navigator.serviceWorker
  return new Promise((resolve) => {
    function finish() {
      clearTimeout(timer)
      sw.removeEventListener('controllerchange', finish)
      resolve(sw.controller === worker)
    }
    const timer = setTimeout(finish, WAIT)
    sw.addEventListener('controllerchange', finish)
    worker.postMessage({ type: 'SKIP_WAITING' })
  })
}

export async function updateApp() {
  if (busy.value || !navigator.onLine) return
  busy.value = true
  try {
    if (
      changed ||
      (registration?.waiting && (await activate(registration.waiting)))
    ) {
      location.reload()
    }
  } finally {
    busy.value = false
  }
}

// Consume the marker on the first load after an update. A browser that blocks
// session storage can still use Update, but must never enter a reload loop.
function canReloadOnce() {
  try {
    if (sessionStorage.getItem(RELOADED)) {
      sessionStorage.removeItem(RELOADED)
      return false
    }
    sessionStorage.setItem(RELOADED, '1')
    sessionStorage.removeItem(RELOADED)
    return true
  } catch {
    return false
  }
}

async function start(canActivate: () => boolean): Promise<boolean> {
  const sw = navigator.serviceWorker
  let controller = sw.controller
  sw.addEventListener('controllerchange', () => {
    // The first installation also claims this page. It is already up to date.
    if (controller && controller !== sw.controller) changed = true
    controller = sw.controller
    refreshNotice()
  })
  sw.addEventListener('message', onMessage)
  const [marked, current] = await Promise.all([
    markWindow(),
    sw.getRegistration(),
  ])
  if (current) watchRegistration(current)

  function watchForUpdates() {
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('online', onReturn)
    window.addEventListener('offline', refreshNotice)
    setTimeout(askToClean, CLEAN_AFTER)
    if (!current && navigator.onLine) register()
    else finishAppCopy()
  }
  // Give the first page the connection before fetching the offline copy.
  if (current || document.readyState === 'complete') watchForUpdates()
  else window.addEventListener('load', watchForUpdates, { once: true })

  if (!canReloadOnce() || !current?.waiting || !marked || !navigator.onLine)
    return false
  const { held } = await navigator.locks.query()
  if (
    !canActivate() ||
    held?.filter((lock) => lock.name === WINDOW).length !== 1
  )
    return false
  return current.waiting ? activate(current.waiting) : changed
}

// A late controller change may show the button. Only the first three seconds
// before the database opens can trigger an automatic reload.
export async function updateBeforeStartup(): Promise<boolean> {
  // The store of the phone updates a phone app.
  if (!import.meta.env.PROD || !navigator.serviceWorker || isPhoneApp())
    return false
  let expired = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      expired = true
      resolve(false)
    }, WAIT)
  })
  try {
    if (await Promise.race([start(() => !expired), timeout])) {
      sessionStorage.setItem(RELOADED, '1')
      location.reload()
      return true
    }
  } catch {
    // A browser may block access to the offline copy.
  } finally {
    clearTimeout(timer)
  }
  return false
}
