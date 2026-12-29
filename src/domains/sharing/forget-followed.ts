import {
  forgetTripMap,
  MapBusy,
  withMapAccess,
} from '@/domains/map/services/saved-map'
import { useMapCoreStore } from '@/domains/map/stores/use-map-core'
import { forgetSeenPlan } from '@/domains/today/seen-plan'
import { forgetComingTrip } from '@/domains/today/today-tab'
import { usePreferencesStore } from '@/shared/stores/preferences-store'

const FOLLOWED_ID = /shared-[0-9a-f]{32}/g

/** Each followed trip that has something outside the database. */
async function tripsWithTraces(): Promise<ReadonlySet<string>> {
  const places = [
    ...Object.entries(localStorage).flat(),
    ...(globalThis.caches ? await caches.keys() : []),
  ]
  return new Set(places.flatMap((text) => text.match(FOLLOWED_ID) ?? []))
}

/**
 * Deletes what a followed trip leaves outside the database: its saved map with the
 * list of stops, its last map view, its screen settings and the plan last seen.
 *
 * It looks for each trip that is gone, and not only for the one that ended now. So a
 * page that closes too early, or a map that still saves, gets another try later.
 */
export async function forgetGoneTrips(
  followed: ReadonlySet<string>,
): Promise<void> {
  for (const tripId of await tripsWithTraces()) {
    if (followed.has(tripId)) continue
    try {
      await withMapAccess(tripId, () => forgetTripMap(tripId))
    } catch (error) {
      if (error instanceof MapBusy) continue
      throw error
    }
    forgetTripNotes(tripId)
  }
}

export function forgetTripNotes(tripId: string) {
  useMapCoreStore().forgetViewport(tripId)
  const settings = usePreferencesStore()
  if (
    Object.hasOwn(settings.sheetDetentByTrip, tripId) ||
    Object.hasOwn(settings.onboardingDismissedTrips, tripId)
  )
    settings.forgetTrip(tripId)
  forgetSeenPlan(tripId)
  forgetComingTrip(tripId)
}
