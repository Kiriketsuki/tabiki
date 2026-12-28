import { daysBetweenISO } from './date-iso'

// Leave room in the file count for the trip header, share details and days
// with stops that the person kept outside the new dates.
export const MAX_TRIP_DAYS = 900
export const TRIP_TOO_LONG =
  'This trip is too long for Tabiki. It has more than 900 days. Look at the year of its dates.'

/** Both the first date and the last date need a day. */
export function tripDays(start: string, end: string): number {
  return daysBetweenISO(start, end) + 1
}
