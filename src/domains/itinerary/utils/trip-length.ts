import { daysBetweenISO } from './date-iso'

export const MAX_TRIP_DAYS = 1_000
export const TRIP_TOO_LONG =
  'This trip is too long for Tabiki. It has more than 1,000 days. Look at the year of its dates.'

/** Both the first date and the last date need a day. */
export function tripDays(start: string, end: string): number {
  return daysBetweenISO(start, end) + 1
}
