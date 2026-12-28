import { walkBetween, type Walk } from '@/domains/route/services/saved-walks'
import { localTime } from '@/shared/clock'
import { pointOf } from '@/shared/point'
import { isFixedStop } from './fixed-stops'
import { buildTimeline, isTimed } from './timeline'
import type { TimedStop, TodayStop, TodayTrip } from './timeline'

export interface LeaveTime {
  /** The minutes on foot, rounded up to 5. */
  readonly minutes: number
  /** The place where the way starts. The app does not know where the person is. */
  readonly from: string
  /** Missing when this moment is over. The way itself stays true. */
  readonly leaveBy?: string
}

const STEP_MS = 5 * 60_000
const RESERVE_MS = 5 * 60_000
/** Nobody waits at a stop with a booking, so it needs more room. */
const FIXED_RESERVE_MS = 10 * 60_000

/**
 * The way on foot to the next stop, or nothing. A wrong time is worse than no
 * time, so each doubt gives nothing. Issue 278 holds the rules.
 */
export function leaveTime(
  trip: TodayTrip,
  next: TodayStop | undefined,
  walks: readonly Walk[],
  now: Date,
  phoneZone: string,
): LeaveTime | undefined {
  if (!next?.item || !isTimed(next) || next.start <= now) return undefined
  const earlier = stopsBefore(buildTimeline(trip, phoneZone), next)
  const before = earlier.at(-1)
  if (!before?.item || isTransport(before) || isTransport(next))
    return undefined

  const from = pointOf(before.item.location)
  const to = pointOf(next.item.location)
  const walk = from && to && walkBetween(walks, from, to)
  if (!walk?.seconds) return undefined

  const way = Math.ceil((walk.seconds * 1000) / STEP_MS) * STEP_MS
  const reserve = isFixedStop(next.item, next.bookings)
    ? FIXED_RESERVE_MS
    : RESERVE_MS
  const latest = next.start.getTime() - way - reserve
  const leave = new Date(Math.floor(latest / STEP_MS) * STEP_MS)
  // The plan has no room for the way, so each time here would be wrong.
  if (earlier.some((stop) => hasPlannedEnd(stop) && stop.end > leave)) {
    return undefined
  }

  return {
    minutes: way / 60_000,
    from: before.item.location?.name?.trim() || before.name,
    leaveBy: leave > now ? localTime(leave, next.zone) : undefined,
  }
}

/** The stops before, on the same day of the trip. Skipped stops are out. */
export function stopsBefore(
  stops: readonly TodayStop[],
  next: TimedStop,
): readonly TimedStop[] {
  return stops
    .filter(isTimed)
    .filter(
      (stop) =>
        stop.id !== next.id &&
        stop.date === next.date &&
        stop.start <= next.start,
    )
}

const isTransport = ({ item }: TodayStop): boolean => item?.type === 'transport'

/** Without a planned end, the timeline ends a stop where the next one starts. */
const hasPlannedEnd = ({ item }: TodayStop): boolean =>
  Boolean(item?.time_end ?? item?.duration)
