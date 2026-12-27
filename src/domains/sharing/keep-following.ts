import { tellFollowedChange } from './followed-changes'
import type { CheckResult, OpenService } from './services/open-service'

const CHECK_MS = 5 * 60_000

/** Checks one trip and tells the pages when it changed. */
export async function checkFollowedTrip(
  opener: OpenService,
  tripId: string,
): Promise<CheckResult> {
  const result = await opener.check(tripId)
  if (result.kind === 'updated' || result.kind === 'stopped') {
    tellFollowedChange(tripId, result.kind)
  }
  return result
}

/**
 * Checks each followed trip when the app opens, when it returns to the front, when
 * the signal comes back, and each five minutes on the screen.
 */
export function keepFollowing(opener: OpenService): () => void {
  const checkAll = async () => {
    for (const { tripId } of await opener.findAll()) {
      await checkFollowedTrip(opener, tripId)
    }
  }
  const check = () => {
    // The page of a link loads nothing before the tap.
    if (document.visibilityState !== 'visible') return
    if (window.location.pathname === '/s') return
    checkAll().catch((error: unknown) => {
      console.error('Tabiki could not check a shared trip', error)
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
