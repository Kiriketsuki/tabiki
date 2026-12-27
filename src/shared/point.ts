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
