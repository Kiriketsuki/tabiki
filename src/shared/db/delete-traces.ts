import { logger } from '@/shared/logger'

/** The oldest versions kept the tickets in this private folder. */
const OLD_TICKETS = 'trkip-bookings'
const PREFERENCES = 'trkip:preferences'

/**
 * The only notes that stay after "Delete all trips". No one of them names a trip or a
 * place. Each other note goes away, so nobody can forget a new kind of note here.
 */
export const KEPT_NOTES: ReadonlySet<string> = new Set([
  PREFERENCES,
  'trkip:theme',
  'trkip:install-prompt-dismissed',
  'trkip:last-rate-table',
  'tabiki:told-works-without-signal',
  'tabiki:keep-trips-refused',
  'tabiki:home-screen-hint-hidden',
  'tabiki:planner-session',
  'tabiki.lastBackup',
  'tabiki.nothingToMove',
])

/** The saved maps, and the marks for the font maps of each ticket. */
const isTripCache = (name: string): boolean =>
  name.startsWith('tabiki-map-') || name.startsWith('tabiki-pdf-ready-')

const isOwnNote = (key: string): boolean => /^(?:tabiki|trkip)[:.]/.test(key)

/** The preferences also hold how the person left the page of each trip. */
function forgetTripPreferences(): void {
  const text = localStorage.getItem(PREFERENCES)
  if (!text) return
  const preferences = JSON.parse(text) as Record<string, unknown>
  localStorage.setItem(
    PREFERENCES,
    JSON.stringify({
      ...preferences,
      sheetDetentByTrip: {},
      onboardingDismissedTrips: {},
    }),
  )
}

function deleteNotes(): void {
  for (const key of Object.keys(localStorage)) {
    if (isOwnNote(key) && !KEPT_NOTES.has(key)) localStorage.removeItem(key)
  }
  forgetTripPreferences()
}

async function deleteCaches(): Promise<void> {
  if (!('caches' in globalThis)) return
  const names = (await caches.keys()).filter(isTripCache)
  await Promise.all(names.map((name) => caches.delete(name)))
}

async function deleteOldTickets(): Promise<void> {
  if (!navigator.storage?.getDirectory) return
  const root = await navigator.storage.getDirectory()
  try {
    await root.removeEntry(OLD_TICKETS, { recursive: true })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return
    throw error
  }
}

/**
 * Deletes what the trips leave outside the database: the saved maps, the oldest
 * tickets and each note about a trip. One part that fails does not stop the others.
 */
export async function deleteTraces(): Promise<void> {
  const parts = await Promise.allSettled([
    Promise.resolve().then(deleteNotes),
    deleteCaches(),
    deleteOldTickets(),
  ])
  for (const part of parts) {
    if (part.status === 'rejected')
      logger.error('[delete] a part of the old data stays', part.reason)
  }
}
