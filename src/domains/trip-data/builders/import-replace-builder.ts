import type { TripFolder } from '@/lib/trkip-format'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { mapDay } from '@/domains/trip-data/mappers/day-mapper'
import {
  buildTripUpdate,
  mapItems,
  type DayChange,
  type TripUpdateResult,
} from './update-builder'

/**
 * Builds the statements for an import with replace. The days and stops become
 * those of the file. The bookings, budget, pins and tags that the file does not
 * mention stay. A restore of a backup needs a full replace instead, and
 * buildReplaceStatements does that.
 */
export function buildImportReplace(
  existing: FullTrip,
  incoming: TripFolder,
  now: string,
): TripUpdateResult {
  const oldDays = new Map(existing.days.map((day) => [day.date, day]))
  const days = incoming.days.map((source): DayChange => {
    const mapped = mapDay(source, incoming.trip.slug)
    const old = oldDays.get(source.date)
    const day = old ? { ...mapped, id: old.id } : mapped
    return {
      day,
      write: old ? 'update' : 'insert',
      items: mapItems(source.items, day.id),
    }
  })
  const usedIds = new Set(days.map((change) => change.day.id))

  return buildTripUpdate({
    existing,
    incoming: incoming.trip,
    now,
    days,
    // Two old days can share a date. Only one of them can stay.
    removedDayIds: existing.days
      .map((day) => day.id)
      .filter((id) => !usedIds.has(id)),
    keptDates: new Set(),
    fileItemIds: new Set(
      incoming.days.flatMap((day) => day.items.map((item) => item.id)),
    ),
  })
}
