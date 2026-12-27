/**
 * When this device got its last full table of exchange rates. It is not in the
 * database, because a backup of another device must not bring it.
 */
export const LAST_TABLE_KEY = 'trkip:last-rate-table'

export function readLastTableTime(): string | null {
  try {
    return localStorage.getItem(LAST_TABLE_KEY)
  } catch {
    // Without this storage the app asks for the table each time.
    return null
  }
}

export function saveLastTableTime(fetchedAt: string): void {
  try {
    localStorage.setItem(LAST_TABLE_KEY, fetchedAt)
  } catch {
    // The rates are saved. Only the next opening asks once more.
  }
}
