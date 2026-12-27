import { logger } from '@/shared/logger'
import { isPhoneApp } from '@/shared/phone-app'

const REFUSED_KEY = 'tabiki:keep-trips-refused'

/** One question for each visit, however many things the person saves. */
let asked: Promise<boolean> | undefined

const storage = () => navigator.storage as StorageManager | undefined

export const canKeepTrips = (): boolean =>
  typeof storage()?.persist === 'function'

/** Tells if the browser keeps the trips when the device runs low on space. */
export async function areTripsKept(): Promise<boolean> {
  // Nobody asks a browser inside the phone app. Step 4 of #12 moves the trips into
  // the database of the phone.
  if (isPhoneApp()) return true
  try {
    return (await storage()?.persisted?.()) ?? false
  } catch {
    return false
  }
}

/** Firefox shows a question to the person. The other browsers decide alone. */
const asksThePerson = (): boolean => /Firefox\//.test(navigator.userAgent)

function wasRefused(): boolean {
  try {
    return localStorage.getItem(REFUSED_KEY) !== null
  } catch {
    return false
  }
}

function rememberAnswer(allowed: boolean): void {
  try {
    if (allowed) localStorage.removeItem(REFUSED_KEY)
    else localStorage.setItem(REFUSED_KEY, 'yes')
  } catch {
    // Without local storage, the next visit can ask once more.
  }
}

async function ask(): Promise<boolean> {
  if (await areTripsKept()) return true
  if (!canKeepTrips()) return false
  try {
    const allowed = await storage()!.persist()
    if (asksThePerson()) rememberAnswer(allowed)
    return allowed
  } catch (error) {
    logger.error('[storage] The browser did not answer the request.', error)
    return false
  }
}

/**
 * Asks the browser to keep the trips. Call it after the person saved something.
 *
 * Firefox gives no answer until the person decides, so nothing may wait for this.
 * Returns false when the browser or the person refuses. The app works in both
 * cases, so a refusal is not an error.
 */
export function askToKeepTrips(): Promise<boolean> {
  if (wasRefused()) return areTripsKept()
  asked ??= ask()
  return asked
}

/** The person asks for it in Settings, so an earlier "no" does not count. */
export function askAgainToKeepTrips(): Promise<boolean> {
  asked = ask()
  return asked
}

/** A question at the start would come before the person knows the app. */
export function keepTripsAtStart(): void {
  if (!asksThePerson()) void askToKeepTrips()
}
