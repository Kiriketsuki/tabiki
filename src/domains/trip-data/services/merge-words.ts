import { formatMoney } from '@/domains/budget/format-money'
import { durationText } from '@/domains/today/today-text'
import type { DayConflict } from '@/domains/trip-data/types/import-types'
import type { Item } from '@/lib/trkip-format'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { pointOf } from '@/shared/point'
import { changedDayFields, changedFields, type DayField } from './compare-stops'

type Stop = Item | PersistedItem

export function countText(same: number, different: number): string {
  const first =
    same === 0
      ? 'No stop is the same.'
      : same === 1
        ? '1 stop is the same.'
        : `${same} stops are the same.`
  const second =
    different === 0
      ? 'No stop is different.'
      : different === 1
        ? '1 is different.'
        : `${different} are different.`
  return `${first} ${second}`
}

/** The line of a stop shows these fields already. */
const SHOWN = new Set(['name', 'type', 'category', 'time_start', 'time_end'])

function placeText(stop: Stop, other: Stop): string {
  const { name, address } = stop.location ?? {}
  const words = [name, address].filter(Boolean).join(', ')
  const point = pointOf(stop.location)
  const hasOtherWords =
    name !== other.location?.name || address !== other.location?.address
  if (hasOtherWords || !point) return words || 'No place'
  return `${words} (${point.lat}, ${point.lng})`
}

const FIELDS: Readonly<Record<string, (stop: Stop, other: Stop) => string>> = {
  location: placeText,
  cost: ({ cost }) =>
    cost ? formatMoney(cost.amount, cost.currency) : 'No price',
  notes: ({ notes }) => {
    if (!notes) return 'No note'
    return typeof notes === 'string' ? notes : JSON.stringify(notes)
  },
  duration: ({ duration }) =>
    duration ? durationText(duration) : 'No duration',
  booked: ({ booked }) => (booked ? 'Booked' : 'Not booked'),
  skipped: ({ skipped }) => (skipped ? 'Skipped' : 'Not skipped'),
  fixed: ({ fixed }) =>
    fixed === undefined
      ? 'Fixed time not set'
      : fixed
        ? 'Fixed time'
        : 'No fixed time',
}

/** What a person needs to tell two versions of one stop apart. */
export function differenceTexts(stop: Stop, other?: Stop): readonly string[] {
  if (!other) return []
  const texts = changedFields(stop, other)
    .filter((field) => !SHOWN.has(field))
    // Without a start, the line shows the duration already.
    .filter((field) => field !== 'duration' || stop.time_start)
    .map((field) => FIELDS[field]?.(stop, other) ?? 'Other details')
  return [...new Set(texts)]
}

/** No box shows the title, the cities and the notes of a day. */
export function dayTexts(conflict: DayConflict): readonly string[] {
  const { title, cities, body } = conflict.incomingDay
  const texts: Readonly<Record<DayField, string>> = {
    title: title
      ? `The file has the title "${title}".`
      : 'The file has no title for this day.',
    cities: cities
      ? 'The file has other cities for this day.'
      : 'The file has no cities for this day.',
    body: body
      ? 'The file has other notes for this day.'
      : 'The file has no notes for this day.',
  }
  return changedDayFields(conflict).map((field) => texts[field])
}
