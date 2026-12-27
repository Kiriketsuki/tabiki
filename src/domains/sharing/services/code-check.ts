import type { TripFolder } from '@/lib/trkip-format'
import { findCodeLines } from './booking-codes'

export interface CodeLine {
  /** Where the planner finds the line, such as "Note of day 2". */
  readonly place: string
  readonly text: string
}

/**
 * Finds the lines that look like a code in the names and the notes of a shared copy.
 * It takes the copy and not the trip, so that it reads exactly what the group gets.
 */
export function findCodesToCheck({
  trip,
  days,
}: TripFolder): readonly CodeLine[] {
  const texts: readonly (readonly [string, unknown])[] = [
    ['Name of the trip', trip.name],
    ['Note of the trip', trip.body],
    ...(trip.bookings ?? []).map(
      ({ name }) => ['Name of a booking', name] as const,
    ),
    ...days.flatMap((day) => [
      [`Title of day ${day.day_number}`, day.title] as const,
      [`Note of day ${day.day_number}`, day.body] as const,
      ...day.items.flatMap((stop) => [
        [`Name of a stop on day ${day.day_number}`, stop.name] as const,
        [`Note of ${stop.name}`, stop['notes']] as const,
      ]),
    ]),
  ]
  return texts.flatMap(([place, text]) =>
    typeof text === 'string'
      ? findCodeLines(text).map((line) => ({ place, text: line }))
      : [],
  )
}
