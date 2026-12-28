import { HaversineService } from '@/domains/route/services/HaversineService'
import {
  saveWalks,
  savedWalks,
  walkBetween,
  type Walk,
} from '@/domains/route/services/saved-walks'
import { fetchWalk } from '@/domains/route/services/walk-client'
import { logger } from '@/shared/logger'
import { pointOf, type Point } from '@/shared/point'
import { stopsBefore } from './leave-time'
import { buildTimeline, isTimed } from './timeline'
import type { TodayTrip } from './timeline'

/** A longer way is no walk. */
const LONGEST_METERS = 3000
/**
 * The terms of FOSSGIS allow an app 10 requests in a minute. The app cannot count
 * the requests of other phones, so each phone stays under that limit alone.
 */
const PAUSE_MS = 6500

export interface Way {
  readonly from: Point
  readonly to: Point
}

const isSame = (a: Point, b: Point): boolean =>
  a.lat === b.lat && a.lng === b.lng

/** The ways between two stops that follow each other on one day, each one once. */
export function waysOf(
  trip: TodayTrip,
  phoneZone: string,
  dates?: readonly string[],
): readonly Way[] {
  const stops = buildTimeline(trip, phoneZone)
  const distance = new HaversineService()
  return stops
    .filter(isTimed)
    .filter(({ date }) => !dates || dates.includes(date))
    .flatMap((next) => {
      const before = stopsBefore(stops, next).at(-1)
      const from = pointOf(before?.item?.location)
      const to = pointOf(next.item?.location)
      const isWalk =
        before?.item?.type !== 'transport' && next.item?.type !== 'transport'
      return from && to && isWalk && !isSame(from, to) ? [{ from, to }] : []
    })
    .filter(
      ({ from, to }) => distance.distanceMeters(from, to) <= LONGEST_METERS,
    )
    .filter(
      (way, index, all) =>
        all.findIndex(
          (other) => isSame(other.from, way.from) && isSame(other.to, way.to),
        ) === index,
    )
}

interface LoadOptions {
  /** The address of the route server. Without it, no request leaves the phone. */
  readonly server?: string
  readonly fetchImpl?: typeof fetch
  readonly pause?: () => Promise<void>
}

const wait = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, PAUSE_MS))

/**
 * Loads the ways of these dates that are missing, one after the other. It stops at the first
 * failure, because a busy server must not get more requests.
 */
export async function loadWalks(
  tripId: string,
  trip: TodayTrip,
  phoneZone: string,
  dates: readonly string[],
  signal: AbortSignal,
  {
    server = import.meta.env.VITE_WALK_SERVER,
    fetchImpl,
    pause = wait,
  }: LoadOptions = {},
): Promise<void> {
  if (!server || !navigator.onLine) return
  const ways = waysOf(trip, phoneZone)
  const kept = savedWalks(tripId).filter((walk) =>
    ways.some(({ from, to }) => walkBetween([walk], from, to)),
  )
  const missing = waysOf(trip, phoneZone, dates).filter(
    ({ from, to }) => !walkBetween(kept, from, to),
  )
  let walks: readonly Walk[] = kept
  try {
    for (const [index, { from, to }] of missing.entries()) {
      if (index > 0) await pause()
      if (signal.aborted) return
      walks = [...walks, await fetchWalk(server, from, to, signal, fetchImpl)]
      if (!saveWalks(tripId, walks)) return
    }
  } catch (error) {
    if (!signal.aborted) logger.error('[today] a way did not load', error)
  }
}
