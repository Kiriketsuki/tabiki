import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { isExampleTripId } from '@/domains/trip/example-trip'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { isValidDate } from '@/lib/trkip-format/validator/utils'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { localDate } from '@/shared/clock'
import { todayDate } from './next-stop'
import { firstDate, lastDate } from './timeline'
import type { ComingTrip } from './today-tab'
import type { TodayTrip } from './timeline'

/** No two places on Earth differ by more than two dates. */
const DATES_OF_DOUBT = 2
const QUARTER_HOUR_MS = 15 * 60_000

/**
 * The trip whose Today screen counts now: from the start of the day before the
 * trip until the end of its last day. Of two trips that run, the one that
 * started last counts. A trip that starts tomorrow waits for a trip that runs.
 */
export function pickActiveTrip<Trip extends TodayTrip>(
  trips: readonly Trip[],
  now: Date,
  phoneZone: string,
): Trip | undefined {
  const near = trips
    .filter(
      ({ trip, days }) =>
        isValidDate(trip.start_date) &&
        isValidDate(trip.end_date) &&
        days.every(({ date }) => isValidDate(date)),
    )
    .map((trip) => ({
      trip,
      date: todayDate(trip, now, phoneZone),
      first: firstDate(trip),
      last: lastDate(trip),
    }))
    .sort((a, b) => b.first.localeCompare(a.first))
  const running = near.find(
    ({ date, first, last }) => first <= date && date <= last,
  )
  const tomorrow = near.find(
    ({ date, first }) => date === addDaysISO(first, -1),
  )
  return (running ?? tomorrow)?.trip
}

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

/** Reads the near trips in full and picks the one that runs now. */
export async function findActiveTrip(
  db: ISqliteAdapter,
  slugs: readonly string[],
  now: Date,
  phoneZone: string,
): Promise<string | undefined> {
  const repository = new TripRepository(db)
  const trips: FullTrip[] = []
  for (const slug of slugs) {
    const trip = await repository.findWithEverything(slug)
    if (trip) trips.push(trip)
  }
  return pickActiveTrip(trips, now, phoneZone)?.trip.slug
}
