// The part of the offline worker that keeps planner-only files (places, import,
// share, backup, and example trip). A friend who only reads a shared trip never
// downloads them. The first own trip or planner action caches them for flight mode,
// and an update on a planner phone loads the new copies before taking over.

const PLANNER_FILES = __PLANNER_FILES__
const PLANNER_CACHE = 'tabiki-planner-files'
const PLANNER_MARK = '/__tabiki-planner__'
const ANY_PLANNER_FILE =
  /^\/assets\/(?:places|ImportView|ShareView|backup-service)-[\w-]+\.js$/

async function loadPlannerFile(cache, file) {
  const response = await fetch(file)
  const isPage = /html/i.test(response.headers.get('Content-Type') ?? '')
  if (!response.ok || isPage) throw new Error(`Missing planner file: ${file}`)
  await cache.put(file, response)
}

async function loadMissingPlannerFiles() {
  const cache = await caches.open(PLANNER_CACHE)
  await cache.put(PLANNER_MARK, new Response('1'))
  await Promise.all(
    PLANNER_FILES.map(async (file) => {
      if (!(await cache.match(file))) await loadPlannerFile(cache, file)
    }),
  )
}

/**
 * True when this phone already uses planner files, either in the planner cache
 * or in an older Workbox precache from a version before this split.
 */
async function holdsAnyPlannerFiles() {
  for (const name of await caches.keys()) {
    const keys = await (await caches.open(name)).keys()
    if (name === PLANNER_CACHE && keys.length > 0) return true
    if (keys.some(({ url }) => ANY_PLANNER_FILE.test(new URL(url).pathname))) {
      return true
    }
  }
  return false
}

async function isSharedLinkFirstVisit() {
  if (self.registration.active) return false
  const windows = await self.clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  })
  return (
    windows.length > 0 &&
    windows.every((client) => new URL(client.url).pathname === '/s')
  )
}

async function installPlannerFiles() {
  const hadPlanner = await holdsAnyPlannerFiles()
  if (PLANNER_FILES.length === 0) return
  const shouldLoad =
    hadPlanner ||
    (!self.registration.active && !(await isSharedLinkFirstVisit()))
  if (!shouldLoad) return
  const cache = await caches.open(PLANNER_CACHE)
  for (const file of PLANNER_FILES) {
    const known = (await cache.match(file))
      ? undefined
      : await caches.match(file)
    if (known) await cache.put(file, known)
  }
  await loadMissingPlannerFiles()
}

async function cleanPlannerFiles() {
  const names = await caches.keys()
  if (!names.includes(PLANNER_CACHE)) return
  const cache = await caches.open(PLANNER_CACHE)
  const current = new Set([
    new URL(PLANNER_MARK, location.origin).href,
    ...PLANNER_FILES.map((file) => new URL(file, location.origin).href),
  ])
  for (const request of await cache.keys()) {
    if (!current.has(request.url)) await cache.delete(request)
  }
}

self.addEventListener('install', (event) =>
  event.waitUntil(installPlannerFiles()),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(cleanPlannerFiles()),
)

async function ensurePlannerFilesReady() {
  if (!(await holdsAnyPlannerFiles())) return true
  await loadMissingPlannerFiles()
  const cache = await caches.open(PLANNER_CACHE)
  const found = await Promise.all(
    PLANNER_FILES.map((file) => cache.match(file)),
  )
  return found.every(Boolean)
}

self.addEventListener('message', (event) => {
  const type = event.data?.type
  if (type !== 'KEEP_PLANNER_FILES' && type !== 'ENSURE_PLANNER_FILES') return
  const port = event.ports?.[0]
  const work =
    type === 'ENSURE_PLANNER_FILES'
      ? ensurePlannerFilesReady()
      : loadMissingPlannerFiles().then(() => true)
  event.waitUntil(
    work
      .then((ok) => port?.postMessage({ ok }))
      .catch(() => port?.postMessage({ ok: false })),
  )
})

self.addEventListener('fetch', (event) => {
  const { pathname } = new URL(event.request.url)
  if (!PLANNER_FILES.includes(pathname)) return
  event.stopImmediatePropagation()
  event.respondWith(
    caches
      .open(PLANNER_CACHE)
      .then((cache) => cache.match(pathname))
      .then((known) => known ?? fetch(event.request)),
  )
})
