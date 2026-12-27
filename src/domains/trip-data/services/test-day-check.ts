import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { PlanSnapshotRepository } from '@/domains/today/repositories/PlanSnapshotRepository'
import { areSameStops } from '@/domains/today/same-stop'
import { BackupError } from '../adapters/backup-archive'
import type { TripBackup } from '../repositories/BackupRepository'

/** A test day keeps the real plan outside the trip, so the person must end it first. */
export class TestDayOpenError extends BackupError {}

type RealPlans = ReadonlyMap<string, readonly PersistedItem[]>

const byId = (stops: readonly PersistedItem[]): readonly PersistedItem[] =>
  [...stops].sort((a, b) => (a.id < b.id ? -1 : 1))

async function readRealPlans(db: ISqliteAdapter): Promise<RealPlans> {
  const plans = new PlanSnapshotRepository(db)
  const found = new Map<string, readonly PersistedItem[]>()
  for (const tripId of await plans.tripsWith('test')) {
    const plan = await plans.find(tripId, 'test')
    if (plan) found.set(tripId, plan.before.stops)
  }
  return found
}

/**
 * Reads trips for a backup and refuses the pretended plan of a test day. A test day
 * can end or start in another window during the read, so this looks before and after.
 */
export async function readRealTrips(
  db: ISqliteAdapter,
  read: () => Promise<TripBackup[]>,
): Promise<TripBackup[]> {
  const before = await readRealPlans(db)
  const trips = await read()
  const after = await readRealPlans(db)
  for (const { trip, items } of trips) {
    const isPretended = [before.get(trip.id), after.get(trip.id)].some(
      (plan) => plan && !areSameStops(byId(plan), byId(items)),
    )
    if (isPretended) {
      throw new TestDayOpenError(
        `A test day changed the plan of ${trip.name}. A backup would lose the real plan, so Tabiki saved nothing. End the test day and choose which plan to keep. Then back up again.`,
      )
    }
  }
  return trips
}
