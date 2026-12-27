import { tellFollowedChange } from './followed-changes'
import { forgetGoneTrips } from './forget-followed'
import type { CheckResult, OpenService } from './services/open-service'

const CHECK_MS = 5 * 60_000

const clearTraces = async (opener: OpenService): Promise<void> => {
  const trips = await opener.findAll()
  await forgetGoneTrips(new Set(trips.map(({ tripId }) => tripId)))
}

/** The next check tries again, so a failure must not hide that the trip is gone. */
const clearTracesNowOrLater = (opener: OpenService): Promise<void> =>
  clearTraces(opener).catch((error: unknown) => {
    console.error('Tabiki could not clear a trip that is gone', error)
  })

/** Checks one trip and tells the pages when it changed. */
export async function checkFollowedTrip(
  opener: OpenService,
  tripId: string,
): Promise<CheckResult> {
  const result = await opener.check(tripId)
  if (result.kind === 'updated' || result.kind === 'stopped') {
    tellFollowedChange(tripId, result.kind)
  }
  if (result.kind === 'stopped') await clearTracesNowOrLater(opener)
  return result
}

/** Takes the trip and its saved map off this phone. The server learns nothing. */
export async function removeFollowedTrip(
  opener: OpenService,
  tripId: string,
): Promise<void> {
  await opener.remove(tripId)
  await clearTracesNowOrLater(opener)
}

/**
 * Checks each followed trip when the app opens, when it returns to the front, when
 * the signal comes back, and each five minutes on the screen.
 */
export function keepFollowing(opener: OpenService): () => void {
  const checkAll = async () => {
    for (const { tripId } of await opener.findAll()) {
      // A problem with one trip must not hold back the stop of the next one.
      await checkFollowedTrip(opener, tripId).catch((error: unknown) => {
        console.error('Tabiki could not check a shared trip', error)
      })
    }
    await clearTraces(opener)
  }
  const check = () => {
    // The page of a link loads nothing before the tap.
    if (document.visibilityState !== 'visible') return
    if (window.location.pathname === '/s') return
    checkAll().catch((error: unknown) => {
      console.error('Tabiki could not check the shared trips', error)
    })
  }
  window.addEventListener('online', check)
  document.addEventListener('visibilitychange', check)
  const timer = window.setInterval(check, CHECK_MS)
  check()
  return () => {
    window.removeEventListener('online', check)
    document.removeEventListener('visibilitychange', check)
    window.clearInterval(timer)
  }
}
