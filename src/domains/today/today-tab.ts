import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import { isValidDate } from '@/lib/trkip-format/validator/utils'
import { clock, localDate, phoneTimeZone } from '@/shared/clock'
import { logger } from '@/shared/logger'

/** What the first paint needs to know about a trip. */
export interface ComingTrip {
  readonly id: string
  readonly slug: string
  readonly start_date: string
  readonly end_date: string
}

/**
 * The bar shows "Today" before the database is open, so that no entry moves later.
 * This list only guesses. The database has the last word at the next page.
 */
const KEY = 'tabiki:coming-trips'
const MOST_TRIPS = 20

function isTrip(value: unknown): value is ComingTrip {
  const trip = value as Partial<ComingTrip> | null
  return (
    typeof trip?.id === 'string' &&
    typeof trip.slug === 'string' &&
    typeof trip.start_date === 'string' &&
    typeof trip.end_date === 'string' &&
    isValidDate(trip.start_date) &&
    isValidDate(trip.end_date)
  )
}

/** Undefined means that this phone has no list yet. */
function readTrips(): readonly ComingTrip[] | undefined {
  try {
    const trips: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return Array.isArray(trips) ? trips.filter(isTrip) : undefined
  } catch {
    return undefined
  }
}

export function rememberTrips(trips: readonly ComingTrip[]): void {
  const coming = trips
    .filter(isTrip)
    .map(({ id, slug, start_date, end_date }) => ({
      id,
      slug,
      start_date,
      end_date,
    }))
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
    .slice(0, MOST_TRIPS)
  try {
    localStorage.setItem(KEY, JSON.stringify(coming))
  } catch (error) {
    // The app works without the list. Then "Today" comes a moment later.
    logger.error('[today] the list of coming trips was not saved', error)
  }
}

export function comingTripIds(): string[] {
  return readTrips()?.map(({ id }) => id) ?? []
}

export function forgetComingTrip(tripId: string): void {
  const trips = readTrips()
  if (trips?.some(({ id }) => id === tripId)) {
    rememberTrips(trips.filter(({ id }) => id !== tripId))
  }
}

/** The same rule as `pickActiveTrip`, with the date of the phone. */
export function guessTodayTab(testTripId?: string): {
  readonly isKnown: boolean
  readonly slug?: string
} {
  const trips = readTrips()
  if (!trips) return { isKnown: false }
  const date = localDate(clock.now(), phoneTimeZone())
  const mine = trips
    .filter(({ id }) => !testTripId || id === testTripId)
    .sort((a, b) => b.start_date.localeCompare(a.start_date))
  // The list can be older than the test day. Then the database gives the answer.
  if (testTripId && mine.length === 0) return { isKnown: false }
  const trip =
    mine.find((one) => one.start_date <= date && date <= one.end_date) ??
    mine.find((one) => date === addDaysISO(one.start_date, -1))
  return { isKnown: true, slug: trip?.slug }
}
