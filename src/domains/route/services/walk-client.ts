import { browserFetch } from '@/shared/browser-fetch'
import type { Point } from '@/shared/point'
import type { Walk } from './saved-walks'

const APP_NAME = 'tabiki.tetsuhiro.dev'
/** The service takes 5.1 km an hour. A person with a bag and a map is slower. */
const WALKING_SPEED_KMH = 4.3
/** An answer outside these speeds has other units or is no walk. */
const SLOWEST_KMH = 2
const FASTEST_KMH = 6

interface RouteAnswer {
  readonly trip?: {
    readonly summary?: { readonly time?: unknown; readonly length?: unknown }
  }
}

/** The request holds two points and no name, date or trip. */
function requestOf(from: Point, to: Point): string {
  return JSON.stringify({
    locations: [from, to].map(({ lat, lng }) => ({ lat, lon: lng })),
    costing: 'pedestrian',
    costing_options: { pedestrian: { walking_speed: WALKING_SPEED_KMH } },
    units: 'kilometers',
    directions_type: 'none',
  })
}

export class WalkServerError extends Error {}

/** Asks `server` for one way on foot. The walk has no length when no way is possible. */
export async function fetchWalk(
  server: string,
  from: Point,
  to: Point,
  signal: AbortSignal,
  fetchImpl: typeof fetch = browserFetch,
): Promise<Walk> {
  const noWay: Walk = { from, to, seconds: 0, meters: 0 }
  const url = `${server}?json=${encodeURIComponent(requestOf(from, to))}`
  const response = await fetchImpl(url, {
    headers: { 'X-Client-Id': APP_NAME },
    // The terms of the server ask for the address of the page.
    referrerPolicy: 'strict-origin',
    signal,
  })
  // The server answers 400 when no way connects the two points.
  if (response.status === 400) return noWay
  if (!response.ok) {
    throw new WalkServerError(`The route server answered ${response.status}.`)
  }
  const { trip } = (await response.json()) as RouteAnswer
  const { time, length } = trip?.summary ?? {}
  if (typeof time !== 'number' || typeof length !== 'number') return noWay
  const speed = length / (time / 3600)
  // This also refuses NaN, which a time of zero gives.
  if (!(speed >= SLOWEST_KMH && speed <= FASTEST_KMH)) return noWay
  return {
    from,
    to,
    seconds: Math.round(time),
    meters: Math.round(length * 1000),
  }
}
