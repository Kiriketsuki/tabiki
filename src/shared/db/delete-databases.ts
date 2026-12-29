import { isPhoneApp } from '@/shared/phone-app'
import { choiceForDelete } from '@/shared/phone-choices'
import { restartClean } from './delete-traces'

// A new name. The old store, trkip-vfs, can hold damaged keys.
export const TRIP_DATABASE = 'tabiki-vfs'

/** Each store that Tabiki ever made. Firefox before version 126 cannot list them. */
const KNOWN_DATABASES = [TRIP_DATABASE, 'trkip-vfs', 'tabiki-attachments']

const BLOCKED_MS = 3_000

let isMine = false

export class PhoneFullError extends Error {
  constructor() {
    super(
      'This phone is full. Free some space and try again. You may need to save your maps again.',
    )
    this.name = 'PhoneFullError'
  }
}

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
export async function deleteDatabases(endSignIn?: string): Promise<void> {
  isMine = true
  if (!isPhoneApp()) return deleteBrowserDatabases()
  const { withAttachmentAccess } =
    await import('@/domains/booking/services/attachment-cleanup')
  if (await withAttachmentAccess(() => deleteOnPhone(false, endSignIn))) return
  // A map save takes the map lock first. Never wait for it with the ticket lock.
  await makeRoomForDelete()
  await withAttachmentAccess(() => deleteOnPhone(true, endSignIn))
}

/** Only the saved maps of this app can make room for the first write. */
async function makeRoomForDelete() {
  if (!('caches' in globalThis)) return
  try {
    const { forgetMapTiles, tripOfMapCache, withMapAccess } =
      await import('@/domains/map/services/saved-map')
    const trips = new Set((await caches.keys()).map(tripOfMapCache))
    for (const trip of trips) {
      if (!trip) continue
      try {
        await withMapAccess(trip, () => forgetMapTiles(trip))
      } catch {
        // Skip a busy map. The other maps can still free space.
      }
    }
  } catch {
    // The temporary files alone may have made enough room.
  }
}

async function deleteOnPhone(
  retry: boolean,
  endSignIn?: string,
): Promise<boolean> {
  const { tripDatabase } = await import('./PhoneSqliteAdapter')
  const { tripFiles } = await import('@/domains/booking/services/phone-files')
  const choice = await choiceForDelete(retry)
  if (
    choice &&
    endSignIn &&
    choice.signInId !== '-' &&
    endSignIn !== choice.signInId
  )
    throw new Error('The sign-in changed.')
  const removal = choice
    ? await tripDatabase.delete({
        revision: choice.revision,
        signOut: endSignIn !== undefined,
      })
    : ({ full: true } as const)
  if (removal?.full && retry) throw new PhoneFullError()
  // Only the native delete can move the live tickets. Before a retry clear
  // temporary files only. The open trips and browser stores must stay intact.
  const files = await Promise.allSettled([
    Promise.resolve().then(() => tripFiles.deleteAll({ retiredOnly: true })),
    Promise.resolve().then(() => tripFiles.clearCamera()),
    ...(removal?.full ? [] : [deleteBrowserDatabases()]),
  ])
  if (removal?.full) return false
  for (const result of files) {
    if (result.status === 'rejected') throw new FilesLeftError(result.reason)
  }
  if (removal?.filesLeft) throw new FilesLeftError(new Error('Files remain.'))
  return true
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
