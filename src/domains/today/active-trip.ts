import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { localDate } from '@/shared/clock'
import { todayDate } from './next-stop'
import { firstDate, lastDate } from './timeline'
import type { TodayTrip } from './timeline'

/** No two places on Earth differ by more than two dates. */
const DATES_OF_DOUBT = 2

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

/** Reads only the trips whose dates are near today, and picks one of them. */
export async function findActiveTrip(
  db: ISqliteAdapter,
  now: Date,
  phoneZone: string,
): Promise<string | undefined> {
  const repository = new TripRepository(db)
  const phoneDate = localDate(now, phoneZone)
  const near = (await repository.findAll()).filter(
    (trip) =>
      trip.start_date <= addDaysISO(phoneDate, DATES_OF_DOUBT) &&
      trip.end_date >= addDaysISO(phoneDate, -DATES_OF_DOUBT),
  )
  const trips: FullTrip[] = []
  for (const { slug } of near) {
    const trip = await repository.findWithEverything(slug)
    if (trip) trips.push(trip)
  }
  return pickActiveTrip(trips, now, phoneZone)?.trip.slug
}
