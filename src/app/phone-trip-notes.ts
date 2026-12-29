/** A phone may stop before WebKit or Android writes the last changes to its notes. */
import { withAttachmentAccess } from '@/domains/booking/services/attachment-cleanup'
import { MAP_PREFIX } from '@/domains/map/services/map-notes'
import {
  forgetTripMap,
  MapBusy,
  tripOfMapCache,
  withMapAccess,
} from '@/domains/map/services/saved-map'
import { VIEWPORT_STORAGE_PREFIX } from '@/domains/map/stores/use-map-core'
import { WALKS_PREFIX } from '@/domains/route/services/saved-walks'
import { forgetTripNotes } from '@/domains/sharing/forget-followed'
import { SEEN_PLAN_PREFIX } from '@/domains/today/seen-plan'
import { useTestDayStore } from '@/domains/today/stores/test-day-store'
import { comingTripIds } from '@/domains/today/today-tab'
import type { ISqliteAdapter, SqliteReader } from '@/shared/db/SqliteAdapter'
import { logger } from '@/shared/logger'
import { phoneBackupState } from '@/shared/phone-backup'
import { usePreferencesStore } from '@/shared/stores/preferences-store'

const PREFIXES = [
  MAP_PREFIX,
  VIEWPORT_STORAGE_PREFIX,
  WALKS_PREFIX,
  SEEN_PLAN_PREFIX,
]

/** Only the keys that this app writes for one trip. Never search note contents. */
async function tripsWithNotes() {
  const settings = usePreferencesStore()
  const ids = new Set([
    ...Object.keys(settings.sheetDetentByTrip),
    ...Object.keys(settings.onboardingDismissedTrips),
    ...comingTripIds(),
  ])
  const day = useTestDayStore().test
  if (day) ids.add(day.tripId)
  for (const key of Object.keys(localStorage)) {
    const prefix = PREFIXES.find((value) => key.startsWith(value))
    if (prefix && key.length > prefix.length) ids.add(key.slice(prefix.length))
  }
  if (globalThis.caches) {
    for (const name of await caches.keys()) {
      const id = tripOfMapCache(name)
      if (id) ids.add(id)
    }
  }
  return ids
}

/** The home screen can omit older trips. A short answer from the phone is unsafe. */
async function allTrips(reader: SqliteReader) {
  const rows = await reader.execute(
    'SELECT id FROM trips UNION SELECT id FROM followed_trips',
  )
  const ids = new Set<string>()
  for (const { id } of rows) {
    if (typeof id !== 'string' || !id || ids.has(id)) return
    ids.add(id)
  }
  const count = await reader.execute(
    'SELECT count(*) AS total FROM (SELECT id FROM trips UNION SELECT id FROM followed_trips)',
  )
  if (count.length === 1 && count[0].total === ids.size) return ids
}

/** A restore or import may have brought the trip back while the checks waited. */
async function forgetIfStillGone(reader: SqliteReader, id: string) {
  const rows = await reader.execute(
    'SELECT EXISTS(SELECT 1 FROM trips WHERE id = ? UNION ALL SELECT 1 FROM followed_trips WHERE id = ?) AS present',
    [id, id],
  )
  if (rows.length !== 1 || rows[0].present !== 0) return
  await forgetTripMap(id, true)
  forgetTripNotes(id)
  const day = useTestDayStore()
  if (day.test?.tripId !== id) return
  // Another page can have started a new test while the map was busy.
  day.load()
  if (day.test?.tripId === id) day.end()
}

/** Run after a successful open and migrations. Never remove a ticket here. */
export async function forgetMissingTripNotes(
  db: Pick<ISqliteAdapter, 'transaction'>,
) {
  try {
    if (!db.transaction || (await phoneBackupState()).wasRestored !== false)
      return
    const candidates = await tripsWithNotes()
    if (!candidates.size) return
    const keep = await db.transaction(allTrips)
    if (!keep) return
    for (const id of candidates) {
      if (!id || keep.has(id)) continue
      try {
        // The same order as DeleteTripPanel. Never wait for a map download.
        await withMapAccess(id, () =>
          withAttachmentAccess(async () => {
            await db.transaction?.((reader) => forgetIfStillGone(reader, id))
          }),
        )
      } catch (error) {
        if (!(error instanceof MapBusy))
          logger.error('[phone] could not remove old trip notes')
      }
    }
  } catch {
    // A later start can try again. The person must still be able to open trips.
    logger.error('[phone] could not check the trip notes')
  }
}
