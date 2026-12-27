import { isPhoneApp } from '@/shared/phone-app'

// A new name. The old store, trkip-vfs, can hold damaged keys.
export const TRIP_DATABASE = 'tabiki-vfs'

const BLOCKED_MS = 3_000

let isMine = false

/**
 * Deletes everything that this app keeps in IndexedDB. In the phone app, it also
 * deletes the database and the tickets of the phone. It resolves when the trips are gone, or when a window with an older app still holds them after three seconds.
 */
export async function deleteDatabases(): Promise<void> {
  isMine = true
  if (isPhoneApp()) {
    const { tripDatabase } = await import('./PhoneSqliteAdapter')
    await tripDatabase.delete()
    // The rows are gone now, so no row names a file that is missing.
    const { tripFiles } = await import('@/domains/booking/services/phone-files')
    await tripFiles.deleteAll()
  }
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
