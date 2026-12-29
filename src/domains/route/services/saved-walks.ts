import { isPoint, type Point } from '@/shared/point'

/** One way on foot along real streets, between two exact points. */
export interface Walk {
  readonly from: Point
  readonly to: Point
  /** Zero when no way on foot connects the points. The app then asks once only. */
  readonly seconds: number
  readonly meters: number
}

export const WALKS_PREFIX = 'tabiki:walks:'

const isLength = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

function isWalk(value: unknown): value is Walk {
  const { from, to, seconds, meters } = (value ?? {}) as Partial<Walk>
  return isPoint(from) && isPoint(to) && isLength(seconds) && isLength(meters)
}

const isSamePoint = (a: Point, b: Point): boolean =>
  a.lat === b.lat && a.lng === b.lng

/**
 * The way between these two points. A stop that moved has other points, so an old
 * way never counts for it.
 */
export function walkBetween(
  walks: readonly Walk[],
  from: Point,
  to: Point,
): Walk | undefined {
  return walks.find(
    (walk) => isSamePoint(walk.from, from) && isSamePoint(walk.to, to),
  )
}

/** The ways of a trip on this phone. A backup leaves them out. */
export function savedWalks(tripId: string): readonly Walk[] {
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem(WALKS_PREFIX + tripId) ?? '[]',
    )
    return Array.isArray(saved) ? saved.filter(isWalk) : []
  } catch {
    return []
  }
}

/** Returns false when the phone has no space. The line then stays away. */
export function saveWalks(tripId: string, walks: readonly Walk[]): boolean {
  try {
    localStorage.setItem(WALKS_PREFIX + tripId, JSON.stringify(walks))
    return true
  } catch {
    return false
  }
}

export function forgetWalks(tripId: string): void {
  try {
    localStorage.removeItem(WALKS_PREFIX + tripId)
  } catch {
    // Without access to the storage there is nothing to forget.
  }
}
