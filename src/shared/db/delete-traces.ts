import { logger } from '@/shared/logger'
import { isPhoneApp } from '@/shared/phone-app'
import { isTripNote, writeTripNote } from '@/shared/phone-choices'
import { forgetReport } from '@/shared/report-log'
import type { Preferences } from '@/shared/stores/preferences-store'

// "Delete all trips" removes everything outside the database that this file does not
// name. So a new kind of note goes away too, and nobody must remember to add it.

const PREFERENCES = 'trkip:preferences'
const DELETED_AT = 'tabiki:trips-deleted-at'

/** The notes that stay. No one of them names a trip or a place. */
export const KEPT_NOTES: ReadonlySet<string> = new Set([
  PREFERENCES,
  DELETED_AT,
  'trkip:theme',
  'trkip:plain-letters',
  'trkip:install-prompt-dismissed',
  'trkip:last-rate-table',
  'tabiki:told-works-without-signal',
  'tabiki:keep-trips-refused',
  'tabiki:home-screen-hint-hidden',
  'tabiki:lost-trips-hint-hidden',
  'tabiki:planner-session',
  'tabiki.lastBackup',
  'tabiki.confirmedBackup',
  'tabiki.nothingToMove',
])

/** The app itself. The offline worker deletes the PDF viewer when no ticket is left. */
const KEPT_CACHES = /^(?:workbox-precache|tabiki-pdf-viewer$)/

/** A new preference needs a decision here, or the type check fails. */
const KEPT_PREFERENCES: Readonly<Record<keyof Preferences, boolean>> = {
  listViewportMode: true,
  mapStripHeight: true,
  defaultHomeCurrency: true,
  hasCompletedFirstTrip: true,
  guidedPlanningEnabled: true,
  fieldJournalPosition: true,
  fieldJournalCollapsed: true,
  waveformVisibility: true,
  // The years of a trip.
  waveformWindow: false,
  sheetDetentByTrip: false,
  onboardingDismissedTrips: false,
}

function keepPreferences(): void {
  const text = localStorage.getItem(PREFERENCES)
  if (!text) return
  const kept = Object.entries(JSON.parse(text) as Preferences).filter(
    ([name]) => KEPT_PREFERENCES[name as keyof Preferences],
  )
  localStorage.setItem(PREFERENCES, JSON.stringify(Object.fromEntries(kept)))
}

function deleteNotes(): void {
  for (const key of Object.keys(localStorage)) {
    if (isTripNote(key)) writeTripNote(key)
    else if (!KEPT_NOTES.has(key)) localStorage.removeItem(key)
  }
  keepPreferences()
}

async function deleteCaches(): Promise<void> {
  if (!('caches' in globalThis)) return
  const names = (await caches.keys()).filter((name) => !KEPT_CACHES.test(name))
  await Promise.all(names.map((name) => caches.delete(name)))
}

/** The oldest versions kept the tickets in a private folder. Nothing else is there. */
async function deleteFolders(): Promise<void> {
  if (!navigator.storage?.getDirectory) return
  const root =
    (await navigator.storage.getDirectory()) as FileSystemDirectoryHandle &
      AsyncIterable<[string, FileSystemHandle]>
  const names: string[] = []
  for await (const [name] of root) names.push(name)
  await Promise.all(
    names.map((name) => root.removeEntry(name, { recursive: true })),
  )
}

/**
 * Deletes what the trips leave outside the database. One part that fails does not stop
 * the others.
 */
export async function deleteTraces(): Promise<void> {
  forgetReport()
  const parts = await Promise.allSettled([
    Promise.resolve().then(() => sessionStorage.clear()),
    Promise.resolve().then(deleteNotes),
    deleteCaches(),
    deleteFolders(),
  ])
  for (const part of parts) {
    if (part.status === 'rejected')
      logger.error('[delete] a part of the old data stays', part.reason)
  }
}

// A window can write a note in its last moment, for example at the end of a map
// download. So each window that starts again after the delete cleans once more.
const RESTARTS = 'tabiki:restarts-after-delete'
/** A phone can wake a window hours later. New trips can have their own notes then. */
const LATE_NOTES_MS = 15_000

let hasBegun = false

/**
 * True from the delete until this page starts again. A late part of the page must not write
 * a note of an old trip then.
 */
export const isDeletingAll = () => hasBegun

/** Call this before the delete. The other windows start again during it. */
export function noteDelete(): void {
  hasBegun = true
  try {
    localStorage.setItem(DELETED_AT, String(Date.now()))
  } catch {
    // Without storage, there are no late notes either.
  }
}

/** The moment of the last "Delete all trips", or 0. An older backup lost its list then. */
export function tripsDeletedAt(): number {
  try {
    return Number(localStorage.getItem(DELETED_AT)) || 0
  } catch {
    return 0
  }
}

/** Starts this window again after the delete. */
export function restartClean(): void {
  try {
    sessionStorage.setItem(RESTARTS, '1')
  } catch {
    // Without storage, there are no late notes either.
  }
  window.location.reload()
}

/** Runs at each start, before a page of the app can write a note. */
export async function deleteLateTraces(): Promise<void> {
  try {
    if (!sessionStorage.getItem(RESTARTS)) return
    sessionStorage.removeItem(RESTARTS)
    // A replacement phone screen can already hold another trip. The native
    // generation checks only older copies and never replays the file deletion.
    if (isPhoneApp()) return
    const age = Date.now() - tripsDeletedAt()
    if (age < LATE_NOTES_MS) await deleteTraces()
  } catch (error) {
    logger.error('[delete] the late notes stay', error)
  }
}
