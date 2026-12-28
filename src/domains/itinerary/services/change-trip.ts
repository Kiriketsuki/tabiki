import { PlainError } from '@/domains/trip-data/services/plain-error'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type { PersistedTrip } from '@/domains/trip/models/persisted'
import type { DestinationChanges } from '@/domains/trip/destination-drafts'
import { destinationStatements } from '@/domains/trip/services/destination-statements'
import { DayRepository } from '@/domains/trip/repositories/DayRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { EMPTY_PLAN, planDays } from '@/domains/itinerary/services/plan-days'
import { isISODate } from '@/domains/itinerary/utils/date-iso'
import { generateNanoid } from '@/lib/trkip-format/ids/generate-id'

export interface ChangedTrip {
  readonly trip: PersistedTrip
  readonly createdDayNumbers: readonly number[]
}

/** The part of a trip that the form shows. */
export type TripHead = Pick<PersistedTrip, 'name' | 'start_date' | 'end_date'>

export interface TripEdits {
  readonly destinations?: DestinationChanges
  /**
   * Tabiki offers it for a new price or a new budget. A saved price or budget has a
   * currency of its own. Only an old booking can lack one. The budget counts it in its
   * own currency, so the save writes that one. Without a budget, it is the old currency
   * of the trip. So 100 dollars never turn into 100 yen.
   */
  readonly currency?: string
}

function requireCompleteHead({ name, start_date, end_date }: TripHead): void {
  const isComplete =
    name.trim() !== '' &&
    isISODate(start_date) &&
    isISODate(end_date) &&
    start_date <= end_date
  if (!isComplete) {
    throw new PlainError('A trip needs a name, a start date and an end date.')
  }
}

/**
 * Saves the name and the dates of a trip together with its days. One transaction
 * holds both, so a page that dies never leaves new dates with the old days.
 *
 * @param readFrom The values that the form showed at first. Another tab can change
 *                 the trip while the form is open. This save then writes nothing.
 * @param moveBy Moves each day by this number of days. 0 leaves each stop on its
 *               date. The app cannot know this, so the person chooses.
 * @param edits What the person changed in the other fields of the form.
 */
export async function changeTrip(
  db: ISqliteAdapter,
  trip: PersistedTrip,
  readFrom: TripHead,
  moveBy = 0,
  { destinations, currency }: TripEdits = {},
): Promise<ChangedTrip> {
  requireCompleteHead(trip)
  const { name, start_date, end_date } = readFrom
  const trips = new TripRepository(db)
  const dayRepository = new DayRepository(db)
  const days = await dayRepository.findByTripId(trip.id)
  const datesChanged =
    start_date !== trip.start_date || end_date !== trip.end_date
  const plan = datesChanged
    ? planDays(
        {
          tripId: trip.id,
          days,
          content: await dayRepository.findContent(trip.id),
          startDate: trip.start_date,
          endDate: trip.end_date,
          moveBy,
          oldRange: { startDate: start_date, endDate: end_date },
        },
        generateNanoid,
      )
    : EMPTY_PLAN

  const plannedFrom = { trip: { name, start_date, end_date }, days }
  await dayRepository.saveDays(trip.id, plannedFrom, plan, [
    {
      sql: `UPDATE trips SET name = ?, start_date = ?, end_date = ?, updated_at = ?
            WHERE id = ?`,
      params: [
        trip.name,
        trip.start_date,
        trip.end_date,
        new Date().toISOString(),
        trip.id,
      ],
    },
    ...(currency
      ? [
          {
            sql: `UPDATE bookings SET cost_currency =
                    COALESCE(
                      (SELECT home_currency FROM budget_plans
                        WHERE trip_id = bookings.trip_id),
                      (SELECT home_currency FROM trips
                        WHERE id = bookings.trip_id))
                  WHERE trip_id = ? AND cost_amount IS NOT NULL
                    AND COALESCE(cost_currency, '') = ''`,
            params: [trip.id],
          },
          {
            sql: 'UPDATE trips SET home_currency = ? WHERE id = ?',
            params: [currency, trip.id],
          },
        ]
      : []),
    ...(destinations ? destinationStatements(trip.id, days, destinations) : []),
  ])

  const changed = await trips.findById(trip.id)
  if (!changed)
    throw new PlainError('This trip is not on this device any more.')
  return {
    trip: changed,
    createdDayNumbers: plan.create.map((day) => day.day_number),
  }
}
