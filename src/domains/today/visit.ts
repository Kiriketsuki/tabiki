/**
 * One visit lasts until the person was away for 30 minutes. The app opens Today
 * once for each visit. After that, it never pulls the person back. The real time
 * counts here, because a test day must not end a visit.
 */
const VISIT_KEY = 'tabiki:last-seen'
const VISIT_ENDS_AFTER_MS = 30 * 60_000

export function rememberVisit(): void {
  try {
    sessionStorage.setItem(VISIT_KEY, String(Date.now()))
  } catch {
    // A private window can refuse the storage. Then each start is a new visit.
  }
}

export function isNewVisit(): boolean {
  try {
    const lastSeen = Number(sessionStorage.getItem(VISIT_KEY))
    return Date.now() - lastSeen > VISIT_ENDS_AFTER_MS
  } catch {
    return true
  }
}
