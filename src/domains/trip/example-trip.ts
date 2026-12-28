import { addDaysISO, daysBetweenISO } from '@/domains/itinerary/utils/date-iso'

/**
 * The made-up trip for a person who has none. The id says what it is, so no own trip
 * can become the example, and the example never goes into a backup.
 */
export const EXAMPLE_TRIP_ID = 'example-portugal'

export const isExampleTripId = (tripId: string): boolean =>
  tripId === EXAMPLE_TRIP_ID

/** The first day in the files, a Monday. */
const FIRST_DAY = '2027-05-10'
const WEEK = 7
const WEEKS_AHEAD = 4

/**
 * Moves the example by whole weeks to a start four or five weeks after today. So the
 * weekdays stay, and the example is a trip to plan and not an old one.
 */
export function moveExample(text: string, today: string): string {
  const days = daysBetweenISO(FIRST_DAY, today)
  const weeks = Math.ceil(days / WEEK) + WEEKS_AHEAD
  return text.replace(/\d{4}-\d{2}-\d{2}/g, (date) =>
    addDaysISO(date, weeks * WEEK),
  )
}
