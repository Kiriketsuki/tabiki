import { cacheKey } from '@/shared/cache-key'
import { logger } from '@/shared/logger'
import { isPhoneApp } from '@/shared/phone-app'

// Planner-only chunks (places, import, share, backup, example trip) stay out of
// the default offline copy so a friend reading a shared trip never loads them.
// The first own trip or planner screen caches them via planner-files-worker.js.

export const PLANNER_CACHE = 'tabiki-planner-files'
export const PLANNER_MARK = '/__tabiki-planner__'
const REPLY_MS = 30_000

const isBuiltIn = (): boolean => import.meta.env.DEV || isPhoneApp()

export async function hasPlannerMarker(): Promise<boolean> {
  if (isBuiltIn()) return true
  if (typeof caches === 'undefined') return false
  try {
    const cache = await caches.open(PLANNER_CACHE)
    return Boolean(await cache.match(cacheKey(PLANNER_MARK)))
  } catch {
    return false
  }
}

async function markPlanner(): Promise<void> {
  if (typeof caches === 'undefined') return
  try {
    const cache = await caches.open(PLANNER_CACHE)
    await cache.put(cacheKey(PLANNER_MARK), new Response('1'))
  } catch (reason) {
    logger.error('[planner] could not mark planner offline files', reason)
  }
}

function askWorker(
  worker: ServiceWorker,
  type: 'KEEP_PLANNER_FILES' | 'ENSURE_PLANNER_FILES',
): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof MessageChannel === 'undefined') {
      worker.postMessage({ type })
      resolve(true)
      return
    }
    const channel = new MessageChannel()
    const timeout = setTimeout(() => resolve(false), REPLY_MS)
    channel.port1.onmessage = (event: MessageEvent<{ ok?: boolean }>) => {
      clearTimeout(timeout)
      resolve(event.data?.ok === true)
    }
    try {
      worker.postMessage({ type }, [channel.port2])
    } catch {
      clearTimeout(timeout)
      resolve(false)
    }
  })
}

let loading: Promise<boolean> | undefined
let retryBound = false

function scheduleRetryOnOnline(): void {
  if (retryBound || typeof window === 'undefined') return
  retryBound = true
  window.addEventListener(
    'online',
    () => {
      retryBound = false
      void keepPlannerFiles()
    },
    { once: true },
  )
}

async function cacheAllPlannerFiles(): Promise<boolean> {
  await markPlanner()
  if (typeof navigator === 'undefined' || !navigator.serviceWorker) return true
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    const active = registration?.active ?? navigator.serviceWorker.controller
    const targets = [
      ...new Set(
        [active, registration?.waiting, registration?.installing].filter(
          (worker): worker is ServiceWorker => Boolean(worker),
        ),
      ),
    ]
    if (targets.length === 0) {
      scheduleRetryOnOnline()
      return false
    }
    const results = await Promise.all(
      targets.map((worker) => askWorker(worker, 'KEEP_PLANNER_FILES')),
    )
    const ok = results.every(Boolean)
    if (!ok) scheduleRetryOnOnline()
    return ok
  } catch (reason) {
    logger.error('[planner] could not cache planner files', reason)
    scheduleRetryOnOnline()
    return false
  }
}

/**
 * Confirms that a waiting worker has every planner-only file cached before
 * activating it on a planner phone. Reader phones pass immediately.
 */
export async function ensureWorkerPlannerFiles(
  worker: ServiceWorker,
): Promise<boolean> {
  if (isBuiltIn()) return true
  if (!(await hasPlannerMarker())) return true
  return askWorker(worker, 'ENSURE_PLANNER_FILES')
}

/**
 * Marks this device as a planner and asks the offline worker to cache all
 * planner-only chunks for flight mode. Safe to call repeatedly or offline.
 */
export function keepPlannerFiles(): Promise<boolean> {
  if (isBuiltIn()) return Promise.resolve(true)
  loading ??= cacheAllPlannerFiles().finally(() => {
    loading = undefined
  })
  return loading
}

/**
 * If this device already created or opened planner tools (including while
 * offline), ensure its planner chunks are cached when a signal is available.
 */
export async function resumePlannerFiles(): Promise<void> {
  if (isBuiltIn()) return
  if (await hasPlannerMarker()) void keepPlannerFiles()
}
