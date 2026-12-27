import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import { instantAt, isTimeZone } from '@/shared/clock'
import { resolveZones } from './time-zones'
import { buildTimeline, firstDate, isTimed } from './timeline'
import type { TodayTrip } from './timeline'

/**
 * A setting that pretends that now is a moment of a trip. Only the shared clock
 * changes. Section 6 of the F6.2 design holds the rules.
 */
export interface TestDay {
  readonly tripId: string
  /** The zone of the place at the chosen moment. The band shows its time. */
  readonly zone: string
  /** The pretended time minus the real time, in milliseconds. */
  readonly offset: number
  /** The real start of the test, in milliseconds. */
  readonly startedAt: number
}

export interface TestMoment {
  readonly moment: Date
  readonly zone: string
}

/** Early enough to see a whole day, and late enough to be awake. */
export const MORNING = '09:00'

export const TEST_ENDS_AFTER_MS = 24 * 60 * 60_000

/** A phone corrects its clock by seconds. A clock that is far back ends the test. */
export function isTestOver({ startedAt }: TestDay, realNow: number): boolean {
  return Math.abs(realNow - startedAt) >= TEST_ENDS_AFTER_MS
}

/** The day before the trip, because Today opens on it, and each day of the trip. */
export function testDates(start: string, end: string): readonly string[] {
  const dates = [addDaysISO(start, -1)]
  for (let date = start; date <= end; date = addDaysISO(date, 1)) {
    dates.push(date)
  }
  return dates
}

/** The moment when a clock at the place of the trip shows this date and time. */
export function momentOf(
  trip: TodayTrip,
  date: string,
  time: string,
  phoneZone: string,
): TestMoment {
  const zone = zoneOn(trip, date, time, phoneZone)
  return { moment: instantAt(date, time, zone), zone }
}

/**
 * A day can have two zones. The last stop that started then gives the zone. A
 * day without a plan has the zone of the day before it. Before the trip, the
 * phone is at home.
 */
function zoneOn(
  trip: TodayTrip,
  date: string,
  time: string,
  phoneZone: string,
): string {
  const started = buildTimeline(trip, phoneZone)
    .filter(isTimed)
    .filter((stop) => stop.date === date && stop.item)
    .filter((stop) => stop.start <= instantAt(date, time, stop.zone))
    .at(-1)
  if (started) {
    const { zone, endZone = zone, end } = started
    return end <= instantAt(date, time, endZone) ? endZone : zone
  }
  const lastDay = trip.days
    .filter((day) => day.date <= date)
    .sort((a, b) => a.date.localeCompare(b.date))
    .at(-1)
  const zones = lastDay && resolveZones(trip, phoneZone).days.get(lastDay.id)
  return (lastDay?.date === date ? zones?.start : zones?.end) ?? phoneZone
}

/** The start of a test that asks no question. */
export function firstMorning(trip: TodayTrip, phoneZone: string): TestMoment {
  return momentOf(trip, firstDate(trip), MORNING, phoneZone)
}

/** The start of the first stop after `now`, on any day of the trip. */
export function nextStart(
  trip: TodayTrip,
  now: Date,
  phoneZone: string,
): TestMoment | undefined {
  const next = buildTimeline(trip, phoneZone)
    .filter(isTimed)
    .filter(({ start }) => start > now)
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .at(0)
  return next && { moment: next.start, zone: next.zone }
}

/** Reads a saved test. The storage can hold an old or a broken text. */
export function parseTestDay(text: string | null): TestDay | undefined {
  if (!text) return undefined
  try {
    const { tripId, zone, offset, startedAt } = JSON.parse(text) as Record<
      string,
      unknown
    >
    return typeof tripId === 'string' &&
      isTimeZone(zone) &&
      Number.isFinite(offset) &&
      Number.isFinite(startedAt)
      ? {
          tripId,
          zone,
          offset: offset as number,
          startedAt: startedAt as number,
        }
      : undefined
  } catch {
    return undefined
  }
}
