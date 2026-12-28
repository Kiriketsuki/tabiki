// The first part of the offline worker. It decides when the files of a version come and
// go. The build puts it before the part of the PDF viewer and before Workbox.
//
// Workbox deletes the old files while a new version takes over. Firefox loses its
// registration when it quits during that work, and Tabiki then does not open without a
// signal (#505). So the takeover has no work here. The files go away later, when a page
// of this version asks for it and no other window is open.

/** The start file of this version. Each version has another one. */
const ENTRY = __ENTRY__
/** An installation counts on files that it finds. So nothing may delete them meanwhile. */
const FILES_LOCK = 'tabiki:offline-files'

const installs = []
const cleanings = []
const listen = self.addEventListener.bind(self)
self.addEventListener = (type, listener, options) => {
  if (type === 'install') installs.push(listener)
  else if (type === 'activate') cleanings.push(listener)
  else listen(type, listener, options)
}

/** Runs the listeners of the other parts and waits for their work. */
async function runAll(listeners, event) {
  const work = []
  const { type } = event
  const waitUntil = (promise) => {
    work.push(promise)
    event.waitUntil(promise)
  }
  for (const listener of listeners) listener({ type, waitUntil })
  await Promise.all(work)
}

/** Settings then says that free space helps. A lost signal has another error. */
async function tellAboutSpace(error) {
  if (error?.name !== 'QuotaExceededError') return
  const windows = await self.clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  })
  for (const each of windows) each.postMessage({ type: 'VERSION_DOES_NOT_FIT' })
}

async function install(event) {
  try {
    await navigator.locks.request(FILES_LOCK, () => runAll(installs, event))
  } catch (error) {
    // The first error ends the installation, also when the message fails.
    await tellAboutSpace(error).catch(() => undefined)
    throw error
  }
}

listen('install', (event) => event.waitUntil(install(event)))

// Without this, a page that the person did not open yet is missing after the first visit.
// Nothing waits for it. See above.
listen('activate', () => void self.clients.claim())

/** An old window still needs its files, and a new version already counts on some. */
async function isOnlyVersion() {
  const windows = await self.clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  })
  const { installing, waiting } = self.registration
  return windows.length === 1 && !installing && !waiting
}

listen('message', (event) => {
  const { type, entry } = event.data ?? {}
  if (type !== 'CLEAN_OLD_FILES' || entry !== ENTRY) return
  event.waitUntil(
    navigator.locks.request(FILES_LOCK, { ifAvailable: true }, async (lock) => {
      if (lock && (await isOnlyVersion())) await runAll(cleanings, event)
    }),
  )
})
