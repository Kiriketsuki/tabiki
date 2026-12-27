export interface Point {
  readonly lat: number
  readonly lng: number
}

interface MaybePoint {
  readonly lat?: number | null
  readonly lng?: number | null
}

/**
 * Tells if the coordinates are a real place. Older versions stored 0, 0 for a place
 * that nobody knows, and that is a point in the ocean. So 0, 0 never counts.
 */
export function isPoint<T extends MaybePoint>(
  place: T | null | undefined,
): place is T & Point {
  const { lat, lng } = place ?? {}
  if (typeof lat !== 'number' || typeof lng !== 'number') return false
  const isOnGlobe = Math.abs(lat) <= 90 && Math.abs(lng) <= 180
  return isOnGlobe && (lat !== 0 || lng !== 0)
}

export const pointOf = (
  place: MaybePoint | null | undefined,
): Point | undefined =>
  isPoint(place) ? { lat: place.lat, lng: place.lng } : undefined

/** A destination needs coordinates in the database, so 0, 0 stands for no place. */
const NO_PLACE: Point = { lat: 0, lng: 0 }

/** The coordinates for the database and for a backup. An older version reads both. */
export const toStoredPoint = ({ lat, lng }: MaybePoint): Point =>
  typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : NO_PLACE

/** Leaves out the coordinates that stand for no place. */
export const fromStoredPoint = ({ lat, lng }: Point): Partial<Point> =>
  lat === NO_PLACE.lat && lng === NO_PLACE.lng ? {} : { lat, lng }

/** Leaves out 0, 0 of a stop. Its name and its address stay. */
export function withoutNoPlace<T extends MaybePoint>(location: T): T {
  if (location.lat !== NO_PLACE.lat || location.lng !== NO_PLACE.lng) {
    return location
  }
  return { ...location, lat: undefined, lng: undefined }
}
