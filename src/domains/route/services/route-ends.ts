import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedRoute } from '@/domains/route/models/persisted'
import { HaversineService } from '@/domains/route/services/HaversineService'
import { isFollowedTripId } from '@/domains/sharing/models/followed-trip'
import { pointOf, type Point } from '@/shared/point'

const haversine = new HaversineService()

/** The route server moves an end to a road that is at most 350 meters away. */
const ROAD_LIMIT_M = 400

const isAt = (end: readonly [number, number], { lat, lng }: Point) =>
  end[0] === lng && end[1] === lat

/**
 * Tells if a stored line still joins its two stops. A full phone can save the new
 * place of a stop and then refuse the note that the line is old.
 */
export function joinsStops(
  { trip_id: tripId, geometry, distance_m: distance }: PersistedRoute,
  from: PersistedItem,
  to: PersistedItem,
): boolean {
  const first = pointOf(from.location)
  const last = pointOf(to.location)
  // A followed trip does not keep the places that the lookup found.
  if (!first || !last) return isFollowedTripId(tripId)
  // A straight line has no points of its own, and its length depends on the stops.
  if (!geometry)
    return Math.abs(distance - haversine.distanceMeters(first, last)) < 1
  if (geometry.ends)
    return isAt(geometry.ends[0], first) && isAt(geometry.ends[1], last)

  // An older version did not store the ends that it asked for.
  const start = geometry.coordinates.at(0)
  const end = geometry.coordinates.at(-1)
  if (!start || !end) return true
  const isNear = ([lng, lat]: readonly [number, number], stop: Point) =>
    haversine.distanceMeters({ lat, lng }, stop) <= ROAD_LIMIT_M
  return isNear(start, first) && isNear(end, last)
}
