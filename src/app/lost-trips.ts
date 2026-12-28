import { isOnHomeScreen, isSafariOnPhone } from '@/app/home-screen'
import { phoneKind } from '@/domains/today/maps-link'
import { areTripsKept } from '@/shared/db/persistent-storage'

interface Browser {
  readonly userAgent: string
  readonly maxTouchPoints: number
}

/** Before this version, Safari says that it keeps the trips, and it does not. */
const HONEST_SINCE = 17

const isSafariOnMac = ({ userAgent, maxTouchPoints }: Browser): boolean =>
  phoneKind(userAgent, maxTouchPoints) === 'other' &&
  /Macintosh.*Version\/\d+.*Safari\//.test(userAgent)

/** The version of the engine. A browser on an iPad can hide it. */
function engineVersion({ userAgent }: Browser): number {
  return Number(/(?:Version\/| OS )(\d+)[._]/.exec(userAgent)?.[1] ?? 0)
}

/**
 * The name of a browser that deletes the trips when the person stays away for some
 * weeks, or null. Safari has this rule, and each browser on an iPhone uses its engine.
 * An app on the home screen is safe. Issue #538 names the sources.
 */
export async function browserThatForgets(
  browser: Browser = navigator,
): Promise<'Safari' | 'This browser' | null> {
  const { userAgent, maxTouchPoints } = browser
  const isOnPhone = phoneKind(userAgent, maxTouchPoints) === 'iphone'
  if (isOnHomeScreen() || (!isOnPhone && !isSafariOnMac(browser))) return null
  if (engineVersion(browser) >= HONEST_SINCE && (await areTripsKept()))
    return null
  return !isOnPhone || isSafariOnPhone(browser) ? 'Safari' : 'This browser'
}
