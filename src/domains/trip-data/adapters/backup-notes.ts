import { readTripNote, writeTripNote } from '@/shared/phone-choices'
import { isPhoneApp } from '@/shared/phone-app'

const key = 'tabiki.lastBackup'
const confirmed = 'tabiki.confirmedBackup'
const contentsKey = 'tabiki.lastBackupTrips'

/** Older phone apps counted a tap on a download link, even when no file arrived. */
export function forgetUnconfirmedBackup() {
  if (!isPhoneApp()) return
  try {
    const date = localStorage.getItem(key)
    if (date && date === localStorage.getItem(confirmed)) return
    for (const note of [key, contentsKey, confirmed]) {
      if (note === contentsKey) writeTripNote(contentsKey)
      else if (localStorage.getItem(note) !== null)
        localStorage.removeItem(note)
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

const isSavedTrip = (value: unknown): value is SavedTrip => {
  const { id, name, date } = (value ?? {}) as Record<string, unknown>
  return [id, name, date].every((text) => typeof text === 'string')
}

/** The trips in the last backup, or null when the app does not know them. */
export function lastContents(): readonly SavedTrip[] | null {
  try {
    if (isPhoneApp() && lastBackup() === null) return null
    const saved: unknown = JSON.parse(readTripNote(contentsKey) ?? '')
    return Array.isArray(saved) && saved.every(isSavedTrip) ? saved : null
  } catch {
    return null
  }
}

/** Only a full backup updates the reminder. A browser cannot confirm a download. */
export function rememberBackup(
  date: string,
  trips: readonly SavedTrip[] | null,
  saved: boolean,
) {
  try {
    if (saved) {
      writeTripNote(contentsKey)
      localStorage.setItem(confirmed, date)
    }
    localStorage.setItem(key, date)
    // Without a list, the list of an older backup must go away too.
    writeTripNote(contentsKey, JSON.stringify(trips))
  } catch {
    // The device can still save a file when the browser blocks local storage.
  }
}
