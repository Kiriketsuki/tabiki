import { ref } from 'vue'
import { localDate, phoneTimeZone } from '@/shared/clock'
import { isPhoneApp } from '@/shared/phone-app'
import { saveFile } from '@/shared/save-file'

const key = 'tabiki.lastBackup'
const confirmed = 'tabiki.confirmedBackup'
const contentsKey = 'tabiki.lastBackupTrips'
const week = 7 * 24 * 60 * 60 * 1000

/** Older phone apps counted a tap on a download link, even when no file arrived. */
export function forgetUnconfirmedBackup() {
  if (!isPhoneApp()) return
  try {
    const date = localStorage.getItem(key)
    if (date && date === localStorage.getItem(confirmed)) return
    for (const note of [key, contentsKey, confirmed]) {
      if (localStorage.getItem(note) !== null) localStorage.removeItem(note)
    }
  } catch {
    // Storage can be unavailable on the recovery page.
  }
}

export function lastBackup(): number | null {
  try {
    const date = localStorage.getItem(key)
    if (isPhoneApp() && date !== localStorage.getItem(confirmed)) return null
    const timestamp = Number(date)
    return timestamp > 0 && timestamp <= Date.now() ? timestamp : null
  } catch {
    return null
  }
}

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
    if (isPhoneApp() && lastBackup() === null) return null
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
  const result = await saveFile(file, filename, { shareOnWeb: true })
  if (scope === 'trip' || result === 'cancelled') return result
  try {
    const date = String(now.getTime())
    if (result === 'saved') {
      localStorage.removeItem(contentsKey)
      localStorage.setItem(confirmed, date)
    }
    localStorage.setItem(key, date)
    // Without a list, the list of an older backup must go away too.
    localStorage.setItem(
      contentsKey,
      JSON.stringify(contents.get(bytes) ?? null),
    )
  } catch {
    // The device can still save a file when the browser blocks local storage.
  }
  backupTurns.value += 1
  return result
}
