import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import { isExampleTripId } from '@/domains/trip/example-trip'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { localDate } from '@/shared/clock'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type { ComingTrip } from './today-tab'

/** No two places on Earth differ by more than two dates. */
const DATES_OF_DOUBT = 2
const QUARTER_HOUR_MS = 15 * 60_000

export interface NearTrips {
  readonly slugs: readonly string[]
  /** The same text means the same answer, so nobody must read the trips again. */
  readonly key: string
  /** The trips that are not over, for the first paint of the next start. */
  readonly coming: readonly ComingTrip[]
}

/**
 * Finds the trips whose dates are near today. It reads only the list of trips. Nobody
 * travels with the example, so it counts only during its own test day.
 */
export async function findNearTrips(
  db: ISqliteAdapter,
  now: Date,
  phoneZone: string,
  testTripId?: string,
): Promise<NearTrips> {
  const phoneDate = localDate(now, phoneZone)
  const coming = (await new TripRepository(db).findAll()).filter(
    (trip) =>
      trip.end_date >= addDaysISO(phoneDate, -DATES_OF_DOUBT) &&
      (!isExampleTripId(trip.id) || trip.id === testTripId),
  )
  const near = coming.filter(
    (trip) => trip.start_date <= addDaysISO(phoneDate, DATES_OF_DOUBT),
  )
  // Each time zone changes its date at a full, half or quarter hour.
  const quarter = Math.floor(now.getTime() / QUARTER_HOUR_MS)
  const heads = near.map(({ slug, start_date, end_date, updated_at }) => [
    slug,
    start_date,
    end_date,
    updated_at,
  ])
  return {
    slugs: near.map(({ slug }) => slug),
    key: JSON.stringify([quarter, phoneZone, heads]),
    coming,
  }
}
