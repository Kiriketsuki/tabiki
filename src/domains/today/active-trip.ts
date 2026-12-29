import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { isValidDate } from '@/lib/trkip-format/validator/utils'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { todayDate } from './next-stop'
import { firstDate, lastDate } from './timeline'
import type { TodayTrip } from './timeline'

export { findNearTrips, type NearTrips } from './near-trips'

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
