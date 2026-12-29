import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import { localDate } from '@/shared/clock'
import { datedDays, findToday, resolveZones } from './time-zones'
import { buildTimeline, firstDate, isTimed, lastDate } from './timeline'
import type { TimedStop, TodayStop, TodayTrip } from './timeline'

/**
 * - `before`: the trip starts later
 * - `empty`: today has no plan
 * - `running`: a stop runs now or is still to come today
 * - `done`: the last stop of today is over
 * - `over`: the last stop of the trip is over
 */
export type TodayPhase = 'before' | 'empty' | 'running' | 'done' | 'over'

export interface TodayView {
  /** The date of today at the place of the trip. */
  readonly date: string
  readonly phase: TodayPhase
  /** The stop in the large block. */
  readonly next?: TodayStop
  /** True while the next stop runs. Its label is then "Now". */
  readonly nextIsNow: boolean
  /** The other stops that run now, the latest first. Usually one or none. */
  readonly current: readonly TimedStop[]
  /** The timed stops after the next stop, on the date of the next stop. */
  readonly later: readonly TimedStop[]
  /** The other stops of today without a time. */
  readonly anyTime: readonly TodayStop[]
}

/** The stops that the plan and the map mark. */
export interface StopMarks {
  readonly nextId?: string
  /** The stops that run now. The next stop is one of them in its first minutes. */
  readonly nowIds: readonly string[]
}

const LARGE_AFTER_START_MS = 15 * 60_000

/** Finds the next stop at `now`. Section 1 of the F6.2 design holds the rules. */
export function findNextStop(
  trip: TodayTrip,
  now: Date,
  phoneZone: string,
): TodayView {
  const stops = buildTimeline(trip, phoneZone)
  const date = todayDate(trip, now, phoneZone)
  const running = runningStops(stops, now)
  const ahead = stops.filter((stop) => !isTimed(stop) || stop.start > now)
  const next =
    running.find((stop) => isLarge(stop, now)) ??
    ahead.find((stop) => isTimed(stop) && stop.date <= date) ??
    ahead.find((stop) => stop.date === date) ??
    ahead.find((stop) => stop.date > date) ??
    running.at(0)
  const current = running.filter((stop) => stop !== next)
  const nextIsNow = next !== undefined && isTimed(next) && next.start <= now

  return {
    date,
    phase: phaseOf(trip, stops, date, next, current.length > 0 || nextIsNow),
    next,
    nextIsNow,
    current,
    later: ahead
      .filter(isTimed)
      .filter((stop) => stop !== next && stop.date === next?.date),
    anyTime: stops.filter(
      (stop) => !isTimed(stop) && stop !== next && stop.date === date,
    ),
  }
}

/** The plan and the map get their marks from the view that Today shows. */
export function markStops(
  trip: TodayTrip,
  now: Date,
  phoneZone: string,
): StopMarks {
  const { next, nextIsNow, current } = findNextStop(trip, now, phoneZone)
  const running = nextIsNow && next ? [next, ...current] : current
  return {
    nextId: next?.item?.id,
    nowIds: running.flatMap(({ item }) => (item ? [item.id] : [])),
  }
}

function runningStops(
  stops: readonly TodayStop[],
  now: Date,
): readonly TimedStop[] {
  return stops
    .filter(isTimed)
    .filter((stop) => stop.start <= now && now < stop.end)
    .sort((a, b) => b.start.getTime() - a.start.getTime())
}

/** A late person still needs the address and the code of a stop that started. */
function isLarge({ start, end }: TimedStop, now: Date): boolean {
  const half = (end.getTime() - start.getTime()) / 2
  return now.getTime() - start.getTime() < Math.min(LARGE_AFTER_START_MS, half)
}

function phaseOf(
  trip: TodayTrip,
  stops: readonly TodayStop[],
  date: string,
  next: TodayStop | undefined,
  isRunning: boolean,
): TodayPhase {
  if (!isRunning && date < firstDate(trip)) return 'before'
  if (!next) {
    return stops.length > 0 || date > lastDate(trip) ? 'over' : 'empty'
  }
  if (next.date <= date) return 'running'
  if (!stops.some((stop) => stop.date === date)) return 'empty'
  return isRunning ? 'running' : 'done'
}

/**
 * Before the trip, the phone is at home and its date counts. After it, or on a
 * date with no day in the plan, the place of the last day before counts.
 */
export function todayDate(
  trip: TodayTrip,
  now: Date,
  phoneZone: string,
): string {
  const today = findToday(trip, now, phoneZone)
  if (today) return today.date

  const zones = resolveZones(trip, phoneZone).days
  const days = datedDays(trip.days)
  const [lastDateBefore] = days
    .map((day) => ({
      planned: day.date,
      local: localDate(now, zones.get(day.id)?.end ?? phoneZone),
    }))
    .filter(({ planned, local }) => planned < local)
    .sort((a, b) => b.planned.localeCompare(a.planned))
  if (lastDateBefore) return lastDateBefore.local

  const phoneDate = localDate(now, phoneZone)
  if (days.length === 0) return phoneDate
  const dayBefore = addDaysISO(firstDate(trip), -1)
  return phoneDate < dayBefore ? phoneDate : dayBefore
}
