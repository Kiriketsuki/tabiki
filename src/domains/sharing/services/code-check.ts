import type { FullTrip } from '@/domains/trip/models/persisted'
import { findCodeLines } from './booking-codes'
import { buildSharedCopy, type ShareSwitches } from './shared-copy'

export interface CodeLine {
  /** Where the planner finds the line, such as "Note of day 2". */
  readonly place: string
  readonly text: string
}

/**
 * Finds the lines that look like a code in the names and the notes that go out. It
 * reads the shared copy, so it shows no line that the group does not get.
 */
export function findCodesToCheck(
  source: FullTrip,
  switches: ShareSwitches,
): readonly CodeLine[] {
  const { trip, days } = buildSharedCopy(source, switches)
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
