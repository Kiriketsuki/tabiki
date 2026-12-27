import { ref } from 'vue'
import { localDate, phoneTimeZone } from '@/shared/clock'
import { isStorageFull } from '@/shared/db/storage-full'
import { downloadZip } from './zip-adapter'

const key = 'tabiki.lastBackup'
const week = 7 * 24 * 60 * 60 * 1000

export function lastBackup(): number | null {
  try {
    const timestamp = Number(localStorage.getItem(key))
    return timestamp > 0 && timestamp <= Date.now() ? timestamp : null
  } catch {
    return null
  }
}

const contentsKey = 'tabiki.lastBackupTrips'

/** A trip that a backup holds with all of its files. */
export interface SavedTrip {
  readonly id: string
  readonly name: string
  /** The date of the last change that the backup holds. */
  readonly date: string
  readonly link: string | null
}

const contents = new WeakMap<Uint8Array, readonly SavedTrip[]>()

/** Keeps the list of the trips with the file, until the person saves the file. */
export function keepContents<T extends Uint8Array>(
  bytes: T,
  trips: readonly SavedTrip[],
): T {
  contents.set(bytes, trips)
  return bytes
}

const isSavedTrip = (value: unknown): value is SavedTrip => {
  const { id, name, date } = (value ?? {}) as Record<string, unknown>
  return [id, name, date].every((text) => typeof text === 'string')
}

/** The trips in the last backup, or null when the app does not know them. */
export function lastContents(): readonly SavedTrip[] | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(contentsKey) ?? '')
    return Array.isArray(saved) && saved.every(isSavedTrip) ? saved : null
  } catch {
    return null
  }
}

/** Goes up after each backup and each restore, for a part of the page that compares. */
export const backupTurns = ref(0)

export function backupDue(timestamp: number | null) {
  return timestamp !== null && Date.now() - timestamp >= week
}

export async function saveBackup(
  bytes: Uint8Array,
  scope: 'all' | 'trip' = 'all',
) {
  const now = new Date()
  const filename = `tabiki-${scope === 'trip' ? 'trip-' : ''}${localDate(now, phoneTimeZone())}.zip`
  const file = new File([bytes as Uint8Array<ArrayBuffer>], filename, {
    type: 'application/zip',
  })
  const data = { files: [file] }
  let shared = false
  try {
    if (navigator.canShare?.(data) && navigator.share) {
      await navigator.share(data)
      shared = true
    }
  } catch (error) {
    if (isStorageFull(error)) throw error
    if (error instanceof DOMException && error.name === 'AbortError')
      return 'cancelled'
  }
  if (!shared) downloadZip(file, filename)
  if (scope === 'trip') return shared ? 'shared' : 'download'
  try {
    localStorage.setItem(key, String(now.getTime()))
    // Without a list, the list of an older backup must go away too.
    localStorage.setItem(
      contentsKey,
      JSON.stringify(contents.get(bytes) ?? null),
    )
  } catch {
    // The device can still save a file when the browser blocks local storage.
  }
  backupTurns.value += 1
  return shared ? 'shared' : 'download'
}
