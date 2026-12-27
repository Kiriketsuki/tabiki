import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type {
  PersistedDay,
  PersistedTrip,
} from '@/domains/trip/models/persisted'
import { DayRepository } from '@/domains/trip/repositories/DayRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { changeTrip } from '@/domains/itinerary/services/change-trip'
import {
  holdsText,
  numberByDate,
  type DayContent,
} from '@/domains/itinerary/services/plan-days'
import { addDaysISO, isISODate } from '@/domains/itinerary/utils/date-iso'

type Dates = Pick<PersistedTrip, 'start_date' | 'end_date'>

const hasDates = ({ start_date, end_date }: Dates): boolean =>
  isISODate(start_date) && isISODate(end_date) && start_date <= end_date

async function findTrip(
  db: ISqliteAdapter,
  tripId: string,
): Promise<PersistedTrip> {
  const trip = await new TripRepository(db).findById(tripId)
  if (!trip) throw new Error('This trip is not on this device any more.')
  return trip
}

/**
 * Makes the trip one day longer. The change of the dates adds the day, so this
 * is the same way as a new end date in the trip form. It reads the trip from the
 * database, so that a second call sees the dates of the first.
 *
 * @returns The saved trip, or null for a trip without dates, which has no end
 * to move.
 */
export async function addTripDay(
  db: ISqliteAdapter,
  tripId: string,
): Promise<PersistedTrip | null> {
  const trip = await findTrip(db, tripId)
  if (!hasDates(trip)) return null
  const { name, start_date, end_date } = trip
  const changed = await changeTrip(
    db,
    { ...trip, end_date: addDaysISO(end_date, 1) },
    { name, start_date, end_date },
  )
  return changed.trip
}

/**
 * The days without stops, pins, a title and a text that are outside the trip
 * dates or have no date.
 */
export function findRemovableDays(
  trip: Dates,
  days: readonly PersistedDay[],
  content: DayContent,
): PersistedDay[] {
  const isOutside = ({ date }: PersistedDay): boolean =>
    !isISODate(date) ||
    (hasDates(trip) && (date < trip.start_date || date > trip.end_date))

  return days.filter(
    (day) =>
      isOutside(day) &&
      !content.withStops.has(day.id) &&
      !content.withPins.has(day.id) &&
      !holdsText(day),
  )
}

/**
 * Removes those days and numbers the other days by date. The save checks the
 * trip and its days again in its transaction, so a stop from another window
 * stays.
 *
 * @returns The number of removed days.
 */
export async function removeEmptyDays(
  db: ISqliteAdapter,
  tripId: string,
): Promise<number> {
  const dayRepository = new DayRepository(db)
  const { name, start_date, end_date } = await findTrip(db, tripId)
  const days = await dayRepository.findByTripId(tripId)
  const removeIds = findRemovableDays(
    { start_date, end_date },
    days,
    await dayRepository.findContent(tripId),
  ).map((day) => day.id)
  if (removeIds.length === 0) return 0

  const oldNumbers = new Map(days.map((day) => [day.id, day.day_number]))
  const change = numberByDate(
    days.filter((day) => !removeIds.includes(day.id)),
  ).filter((day) => oldNumbers.get(day.id) !== day.day_number)
  await dayRepository.saveDays(
    tripId,
    { trip: { name, start_date, end_date }, days },
    { create: [], change, removeIds, movePins: [] },
  )
  return removeIds.length
}
