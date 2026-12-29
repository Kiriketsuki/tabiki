import { defineStore } from 'pinia'
import { ref } from 'vue'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { clock, phoneTimeZone } from '@/shared/clock'
import { logger } from '@/shared/logger'
import { findNearTrips } from '../near-trips'
import { rememberTrips, type ComingTrip } from '../today-tab'
import { useTestDayStore } from './test-day-store'

/** Knows whether a trip runs now. The tab bar and the start of the app use it. */
export const useActiveTripStore = defineStore('active-trip', () => {
  const slug = ref<string>()
  /** True after the database gave an answer for the first time. */
  const isKnown = ref(false)
  const testDay = useTestDayStore()
  // Only the shown date fills the list for the first paint. During a test day, the
  // real date would take the tested trip out of it.
  const findShown = rememberTrip(rememberTrips)
  const findReal = rememberTrip()
  let lastTurn = 0

  /** The trip that runs on the real day. A test day does not change it. */
  function findRealTrip(db: ISqliteAdapter): Promise<string | undefined> {
    return findReal(db, new Date())
  }

  /** A real trip matters more than a test, and a deleted trip has no test. */
  async function endTestWhenNeeded(db: ISqliteAdapter): Promise<void> {
    const { test } = testDay
    if (!test) return
    const trip = await new TripRepository(db).findById(test.tripId)
    const isNeeded = !trip || (await findRealTrip(db)) !== undefined
    if (isNeeded && testDay.test?.tripId === test.tripId) testDay.end()
  }

  async function refresh(db: ISqliteAdapter): Promise<void> {
    lastTurn += 1
    const turn = lastTurn
    let found: string | undefined
    try {
      await endTestWhenNeeded(db)
      found = await findShown(db, clock.now(), testDay.test?.tripId)
    } catch (error) {
      // Without this answer, the app still works. Only the Today tab is missing.
      logger.error('[today] the active trip was not found', error)
    }
    // A test day can start or end during a slow read. The newest read counts.
    if (turn !== lastTurn) return
    slug.value = found
    isKnown.value = true
  }

  return { slug, isKnown, refresh, findRealTrip }
})

/** Reads whole trips only when the answer can change. */
function rememberTrip(
  onRead?: (coming: readonly ComingTrip[]) => void,
): (
  db: ISqliteAdapter,
  now: Date,
  onlySlug?: string,
) => Promise<string | undefined> {
  let known: { readonly key: string; readonly slug?: string } | undefined

  return async (db, now, onlySlug) => {
    const zone = phoneTimeZone()
    const near = await findNearTrips(db, now, zone, onlySlug)
    onRead?.(near.coming)
    const key = JSON.stringify([near.key, onlySlug])
    // Each page change asks. A whole trip takes 0.7 seconds in WebKit.
    if (key === known?.key) return known.slug
    const slugs = near.slugs.filter((slug) => !onlySlug || slug === onlySlug)
    // Load timezone lookup data only when a trip is near today.
    const slug =
      slugs.length > 0
        ? await (
            await import('../active-trip')
          ).findActiveTrip(db, slugs, now, zone)
        : undefined
    known = { key, slug }
    return slug
  }
}
