import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { PlanSnapshotRepository } from './repositories/PlanSnapshotRepository'

/**
 * The stop of the real plan. During a test day, the screen shows a pretended
 * one, and a booking must not take its time. A stop that the person added
 * during the test has no saved stop, so it keeps its own time.
 */
export async function realStop(
  db: ISqliteAdapter,
  tripId: string,
  stop: PersistedItem,
): Promise<PersistedItem> {
  const test = await new PlanSnapshotRepository(db).find(tripId, 'test')
  return test?.before.stops.find(({ id }) => id === stop.id) ?? stop
}
