// A new name. The old store, trkip-vfs, can hold damaged keys.
export const TRIP_DATABASE = 'tabiki-vfs'

const BLOCKED_MS = 3_000

let isMine = false

/**
 * Deletes everything that this app keeps in IndexedDB. It resolves when the trips are
 * gone, or when a window with an older app still holds them after three seconds.
 */
export async function deleteDatabases(): Promise<void> {
  isMine = true
  const databases = await indexedDB.databases()
  const requests = databases.map(({ name }) => ({
    name,
    request: name ? indexedDB.deleteDatabase(name) : null,
  }))
  const trips = requests.find(({ name }) => name === TRIP_DATABASE)?.request
  if (!trips) return
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, BLOCKED_MS)
    trips.onsuccess = trips.onerror = () => {
      clearTimeout(timer)
      resolve()
    }
  })
}

/** Another window deleted the trips. This one starts again with an empty app. */
export function restartAfterDelete(): void {
  if (!isMine) window.location.reload()
}
