/**
 * Plans the day rows of a trip for a range of dates.
 *
 * A day belongs to its date. A change of the start or the end therefore leaves
 * each stop on its date, and only the missing dates get a new day. The day
 * numbers follow the dates. A day that holds anything never goes away here.
 *
 * Very old data can hold a day without a date. The app cannot know its place, so
 * that day stays and gets the last number.
 */

import type { PersistedDay } from '@/domains/trip/models/persisted'
import { addDaysISO, isISODate } from '@/domains/itinerary/utils/date-iso'
import {
  MAX_TRIP_DAYS,
  TRIP_TOO_LONG,
  tripDays,
} from '@/domains/itinerary/utils/trip-length'
import { PlainError } from '@/domains/trip-data/services/plain-error'

const FORMAT_VERSION = '1.0'

/** The days of a trip that hold something. */
export interface DayContent {
  readonly withStops: ReadonlySet<string>
  readonly withPins: ReadonlySet<string>
}

export interface DateRange {
  readonly startDate: string
  readonly endDate: string
}

export interface PlanDaysInput extends DateRange {
  readonly tripId: string
  readonly days: readonly PersistedDay[]
  readonly content: DayContent
  /** Moves each day by this number of days. The person chose it. */
  readonly moveBy?: number
  /**
   * The range before a change of the dates. An empty day that the change leaves
   * outside goes away. An empty day that was outside before is from "Add day".
   */
  readonly oldRange?: DateRange
}

export interface DayPlan {
  readonly create: readonly PersistedDay[]
  /** Existing days that get another number or another date. */
  readonly change: readonly PersistedDay[]
  readonly removeIds: readonly string[]
  /** Pins of a removed day go to the other day of the same date. */
  readonly movePins: ReadonlyArray<{
    readonly fromId: string
    readonly toId: string
  }>
}

export const EMPTY_PLAN: DayPlan = {
  create: [],
  change: [],
  removeIds: [],
  movePins: [],
}

const EMPTY_KEYS = new Set([
  'id',
  'trip_id',
  'format_version',
  'date',
  'day_number',
])

const isEmptyValue = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0)

/** A title, a text, cities or an unknown field also count as content. */
export const holdsText = (day: PersistedDay): boolean =>
  Object.entries(day).some(
    ([key, value]) => !EMPTY_KEYS.has(key) && !isEmptyValue(value),
  )

const hasDate = (day: PersistedDay): boolean => isISODate(day.date)

const byDate = (a: PersistedDay, b: PersistedDay): number =>
  Number(hasDate(b)) - Number(hasDate(a)) ||
  a.date.localeCompare(b.date) ||
  a.day_number - b.day_number

/** Gives the days the numbers 1, 2, 3 in the order of their dates. */
export const numberByDate = (days: readonly PersistedDay[]): PersistedDay[] =>
  [...days]
    .sort(byDate)
    .map((day, index) => ({ ...day, day_number: index + 1 }))

function datesBetween(startDate: string, endDate: string): string[] {
  const count = tripDays(startDate, endDate)
  if (count > MAX_TRIP_DAYS) throw new PlainError(TRIP_TOO_LONG)
  return Array.from({ length: count }, (_, offset) =>
    addDaysISO(startDate, offset),
  )
}

/** Dates that more than one day of the trip has. */
export function findDoubleDates(days: readonly PersistedDay[]): string[] {
  const dates = days.filter(hasDate).map((day) => day.date)
  return [
    ...new Set(dates.filter((date, index) => dates.indexOf(date) !== index)),
  ].sort()
}

const isInside = (date: string, range: DateRange): boolean =>
  date >= range.startDate && date <= range.endDate

/**
 * Chooses the days that stay when a date has more than one. Older versions could
 * make a second day for a date. Days with stops or a text all stay, because the
 * app cannot know how to join them. A day with pins only gives them away.
 */
function chooseDays(
  sameDate: readonly PersistedDay[],
  content: DayContent,
): PersistedDay[] {
  const fixed = sameDate.filter(
    (day) => content.withStops.has(day.id) || holdsText(day),
  )
  if (fixed.length > 0) return fixed
  return [sameDate.find((day) => content.withPins.has(day.id)) ?? sameDate[0]]
}

export function planDays(
  input: PlanDaysInput,
  generateId: () => string,
): DayPlan {
  const { tripId, content, startDate, endDate, oldRange, moveBy = 0 } = input
  const isEmpty = (day: PersistedDay): boolean =>
    !content.withStops.has(day.id) &&
    !content.withPins.has(day.id) &&
    !holdsText(day)

  const withoutDate = input.days.filter((day) => !hasDate(day))
  const moved = input.days
    .filter(hasDate)
    .filter((day) => {
      const isLeftOutside =
        oldRange !== undefined &&
        isInside(day.date, oldRange) &&
        !isInside(addDaysISO(day.date, moveBy), { startDate, endDate })
      return !(isLeftOutside && isEmpty(day))
    })
    .map((day) => ({ ...day, date: addDaysISO(day.date, moveBy) }))
    .sort(byDate)

  const groups = [...new Set(moved.map((day) => day.date))].map((date) => {
    const sameDate = moved.filter((day) => day.date === date)
    return { sameDate, chosen: chooseDays(sameDate, content) }
  })
  const kept = groups.flatMap(({ chosen }) => chosen)
  const movePins = groups.flatMap(({ sameDate, chosen }) =>
    sameDate
      .filter((day) => !chosen.includes(day) && content.withPins.has(day.id))
      .map((day) => ({ fromId: day.id, toId: chosen[0].id })),
  )

  const keptDates = new Set(kept.map((day) => day.date))
  const added = datesBetween(startDate, endDate)
    .filter((date) => !keptDates.has(date))
    .map(
      (date): PersistedDay => ({
        id: generateId(),
        trip_id: tripId,
        format_version: FORMAT_VERSION,
        date,
        day_number: 0,
        body: '',
      }),
    )

  const numbered = numberByDate([...kept, ...added, ...withoutDate])
  const oldById = new Map(input.days.map((day) => [day.id, day]))
  const keptIds = new Set([...kept, ...withoutDate].map((day) => day.id))
  return {
    create: numbered.filter((day) => !oldById.has(day.id)),
    change: numbered.filter((day) => {
      const old = oldById.get(day.id)
      return old && (old.date !== day.date || old.day_number !== day.day_number)
    }),
    removeIds: input.days.map((day) => day.id).filter((id) => !keptIds.has(id)),
    movePins,
  }
}
