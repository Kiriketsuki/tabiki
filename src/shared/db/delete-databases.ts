import { isPhoneApp } from '@/shared/phone-app'
import { restartClean } from './delete-traces'

// A new name. The old store, trkip-vfs, can hold damaged keys.
export const TRIP_DATABASE = 'tabiki-vfs'

/** Each store that Tabiki ever made. Firefox before version 126 cannot list them. */
const KNOWN_DATABASES = [TRIP_DATABASE, 'trkip-vfs', 'tabiki-attachments']

const BLOCKED_MS = 3_000

let isMine = false

/** The trips are gone then, so the advice to try again would be wrong. */
export class FilesLeftError extends Error {
  constructor(cause: unknown) {
    super(
      'Tabiki deleted the trips, but some files are still on this phone. Remove the app to delete them.',
      { cause },
    )
    this.name = 'FilesLeftError'
  }
}

/**
 * Deletes everything that this app keeps in IndexedDB. In the phone app, it also
 * deletes the database and the tickets of the phone.
 */
export async function deleteDatabases(): Promise<void> {
  isMine = true
  if (!isPhoneApp()) return deleteBrowserDatabases()
  const { withAttachmentAccess } =
    await import('@/domains/booking/services/attachment-cleanup')
  await withAttachmentAccess(deleteOnPhone)
}

async function deleteOnPhone(): Promise<void> {
  const { tripDatabase } = await import('./PhoneSqliteAdapter')
  const { tripFiles } = await import('@/domains/booking/services/phone-files')
  const removal = await tripDatabase.delete()
  // Only the native delete can move the live tickets. A later reply must never
  // move a folder that belongs to a new trip.
  const files = await Promise.allSettled([
    Promise.resolve().then(() => tripFiles.deleteAll({ retiredOnly: true })),
    Promise.resolve().then(() => tripFiles.clearCamera()),
    deleteBrowserDatabases(),
  ])
  for (const result of files) {
    if (result.status === 'rejected') throw new FilesLeftError(result.reason)
  }
  if (removal?.filesLeft) throw new FilesLeftError(new Error('Files remain.'))
}

async function databaseNames(): Promise<readonly string[]> {
  if (!('databases' in indexedDB)) return KNOWN_DATABASES
  const databases = await indexedDB.databases()
  return databases.flatMap(({ name }) => name ?? [])
}

/**
 * Resolves when the trips are gone, or when a window with an older app still holds
 * them after three seconds.
 */
async function deleteBrowserDatabases(): Promise<void> {
  const requests = (await databaseNames()).map((name) => ({
    name,
    request: indexedDB.deleteDatabase(name),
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
  if (!isMine) restartClean()
}
