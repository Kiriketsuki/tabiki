import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import type { Booking } from '@/lib/trkip-format/types/booking'
import { skippedFields } from '@/lib/trkip-format/parser/field-values'

/** Fields that only make sense together, such as an amount and its currency. */
type Group = readonly string[]

const BOOKING_GROUPS: readonly Group[] = [
  ['cost_amount', 'cost_currency'],
  ['date_start', 'date_end'],
]
const DETAIL_GROUPS: readonly Group[] = [
  ['departure_time', 'arrival_time'],
  ['check_in_time', 'check_out_time'],
]
const COORDINATES = ['lat', 'lng']

/** A skipped field is no request to clear a value or change half of a pair. */
export function keepSkipped<T extends object>(
  saved: T | undefined,
  incoming: T,
  groups: readonly Group[],
  source: object = incoming,
): T {
  const names = skippedFields(source)
  if (!saved || !names.length) return incoming
  const result = { ...incoming }
  const pairs = groups.filter((group) =>
    group.some((key) => names.includes(key)),
  )
  for (const key of [...names, ...pairs.flat()]) {
    result[key as keyof T] = saved[key as keyof T]
  }
  return result
}

/**
 * Puts the fields of a file over the saved fields. A field that the file does
 * not hold is undefined here, and the saved value stays. An empty field of the
 * file is null or an empty text, and it clears the saved value. If the file
 * holds one field of a group, the whole group comes from the file.
 */
export function mergeFields<T extends object>(
  saved: T | null | undefined,
  incoming: T,
  groups: readonly Group[] = [],
): T {
  if (!saved) return incoming
  const values = keepSkipped(saved, incoming, [...groups, COORDINATES])
  const present = Object.entries(values).filter(
    ([, value]) => value !== undefined,
  )
  const held = new Set(present.map(([key]) => key))
  const cleared = groups
    .filter((group) => group.some((key) => held.has(key)))
    .flat()
    .map((key): [string, undefined] => [key, undefined])
  return {
    ...saved,
    ...Object.fromEntries(cleared),
    ...Object.fromEntries(present),
  } as T
}

/**
 * The person chose the stop of the file, so the stop becomes what the file says.
 * A mix of two versions would give a wrong time or place. The saved place stays
 * only if the file gives none, and the stop keeps its name and its day.
 */
export function mergeItem(
  saved: PersistedItem | undefined,
  incoming: PersistedItem,
): PersistedItem {
  if (!saved) return incoming
  const stop = keepSkipped(saved, incoming, [['time_start', 'time_end']])
  if (stop.location) {
    const location = keepSkipped(saved.location, stop.location, [COORDINATES])
    return location === stop.location ? stop : { ...stop, location }
  }
  const keepsPlace =
    stop.location === undefined &&
    stop.name === saved.name &&
    stop.day_id === saved.day_id
  return keepsPlace ? { ...stop, location: saved.location } : stop
}

/** A text without content looks the same as no text, so the saved text stays. */
export const mergeBody = (saved: string, incoming: string): string =>
  incoming === '' ? saved : incoming

export const mergeDay = (
  saved: PersistedDay | undefined,
  incoming: PersistedDay,
): PersistedDay =>
  saved
    ? {
        ...mergeFields(saved, incoming),
        body: mergeBody(saved.body, incoming.body),
      }
    : incoming

/** The mapper fills in a status and dates, so the source tells what is absent. */
export function mergeBooking(
  saved: PersistedBooking | undefined,
  incoming: PersistedBooking,
  source: Booking,
): PersistedBooking {
  if (!saved) return incoming
  // Each type of booking has its own details.
  const details =
    saved.type !== incoming.type
      ? incoming.details
      : incoming.details
        ? mergeFields(saved.details, incoming.details, DETAIL_GROUPS)
        : saved.details
  return {
    ...mergeFields(saved, incoming, BOOKING_GROUPS),
    status: source.status ?? saved.status,
    created_at: saved.created_at,
    details,
  }
}
