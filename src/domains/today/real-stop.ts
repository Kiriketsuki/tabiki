import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { PlanSnapshotRepository } from './repositories/PlanSnapshotRepository'

/**
 * The stop with the day and the time of the real plan. During a test day, the
 * screen shows pretended ones, and a booking must not take them. A new name or
 * kind of the stop stays, because the person chose it. A stop that the person
 * added during the test has no saved stop, so it keeps its own time.
 */
export async function realStop(
  db: ISqliteAdapter,
  tripId: string,
  stop: PersistedItem,
): Promise<PersistedItem> {
  const test = await new PlanSnapshotRepository(db).find(tripId, 'test')
  const saved = test?.before.stops.find(({ id }) => id === stop.id)
  return saved
    ? { ...stop, day_id: saved.day_id, time_start: saved.time_start }
    : stop
}
