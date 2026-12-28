// The part of the offline worker that keeps the PDF viewer. The build puts the names of
// the viewer files into this text, and this text at the top of the worker.
//
// The viewer is large, so a phone gets it only with its first file. No version without
// a viewer may start on a phone with a ticket. So the installation of a new version
// fails when the viewer does not load, and the old version stays in use.

const VIEWER_FILES = __VIEWER_FILES__
const VIEWER_CACHE = 'tabiki-pdf-viewer'
/** A phone that does not answer in this time counts as a phone with a ticket. */
const ANSWER_MS = 5000
const ANY_VIEWER = /^\/assets\/pdf\.(?:worker\.)?min-[\w-]+\.mjs$/
const PICTURE = /\.(?:avif|gif|heic|heif|jpe?g|png|webp)$/i

const after = (ms, answer) =>
  new Promise((resolve) => setTimeout(() => resolve(answer), ms))

/** The names of the attached files. It never makes the store. */
function attachedFiles() {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('tabiki-attachments')
    let isNew = false
    opening.onupgradeneeded = () => {
      isNew = true
      opening.transaction.abort()
    }
    opening.onerror = (event) => {
      event.preventDefault()
      if (isNew) resolve([])
      else reject(opening.error)
    }
    opening.onsuccess = () => {
      const store = opening.result
      const reading = store
        .transaction('files')
        .objectStore('files')
        .getAllKeys()
      reading.onsuccess = () => resolve(reading.result)
      reading.onerror = () => reject(reading.error)
      reading.transaction.oncomplete = () => store.close()
    }
  })
}

/** Older versions kept the files in another store. */
async function hasOlderStore() {
  if (!navigator.storage?.getDirectory) return false
  const root = await navigator.storage.getDirectory()
  return root.getDirectoryHandle('trkip-bookings').then(
    () => true,
    (error) => {
      if (error.name === 'NotFoundError') return false
      throw error
    },
  )
}

async function looksForPdf() {
  try {
    const names = await attachedFiles()
    if (names.some((name) => !PICTURE.test(String(name)))) return true
    // A browser can refuse that store. Then nobody knows, so the phone counts as one
    // with a ticket. A first installation has no older store.
    return await hasOlderStore().catch(() => !!self.registration.active)
  } catch {
    return true
  }
}

const canHoldPdf = () => Promise.race([looksForPdf(), after(ANSWER_MS, true)])

async function load(cache, file) {
  const response = await fetch(file)
  const isPage = /html/i.test(response.headers.get('Content-Type') ?? '')
  if (!response.ok || isPage) throw new Error(`Missing PDF viewer: ${file}`)
  await cache.put(file, response)
}

async function loadMissing() {
  const cache = await caches.open(VIEWER_CACHE)
  await Promise.all(
    VIEWER_FILES.map(async (file) => {
      if (!(await cache.match(file))) await load(cache, file)
    }),
  )
}

/**
 * A version from before the late viewer holds it in its own offline copy. A page of that
 * version does not say when it gets the first ticket, so its phone needs the viewer now.
 */
async function holdsAnyViewer() {
  for (const name of await caches.keys()) {
    const files = await (await caches.open(name)).keys()
    if (files.some(({ url }) => ANY_VIEWER.test(new URL(url).pathname)))
      return true
  }
  return false
}

async function installViewer() {
  const hadViewer = await holdsAnyViewer()
  const cache = await caches.open(VIEWER_CACHE)
  for (const file of VIEWER_FILES) {
    // The version before can hold the same file. A person can add the first ticket
    // there while this version waits, so take the file in any case.
    const known = (await cache.match(file)) ? undefined : await caches.match(file)
    if (known) await cache.put(file, known)
  }
  if (hadViewer || (await canHoldPdf())) await loadMissing()
}

async function cleanViewer() {
  if (!(await canHoldPdf())) {
    await caches.delete(VIEWER_CACHE)
    // The person can add the first ticket in the same moment.
    if (await canHoldPdf()) await loadMissing()
    return
  }
  const cache = await caches.open(VIEWER_CACHE)
  const current = VIEWER_FILES.map((file) => new URL(file, location.origin).href)
  for (const request of await cache.keys()) {
    if (!current.includes(request.url)) await cache.delete(request)
  }
}

self.addEventListener('install', (event) => event.waitUntil(installViewer()))
// This does not run while the version takes over. See offline-files-worker.js.
self.addEventListener('activate', (event) => event.waitUntil(cleanViewer()))

// A page of the version before got its first ticket while this version waits.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'KEEP_PDF_VIEWER')
    event.waitUntil(loadMissing().catch(() => undefined))
})

self.addEventListener('fetch', (event) => {
  const { pathname } = new URL(event.request.url)
  if (!VIEWER_FILES.includes(pathname)) return
  // Workbox has a rule for these files too, for the viewer of an old window.
  event.stopImmediatePropagation()
  event.respondWith(
    caches
      .open(VIEWER_CACHE)
      .then((cache) => cache.match(pathname))
      .then((known) => known ?? fetch(event.request)),
  )
})
