import type { Map as MapLibreMap } from 'maplibre-gl'
import { cameraDuration } from '@/shared/motion'
import type { Point } from '@/shared/point'
import { PERSON_MOVE } from './person-move'

/** From here on, a finger covers a few streets. Further away, it covers a region. */
const NEAR_ZOOM = 10
/**
 * Three levels make the map eight times larger. The place under a finger then still
 * lies inside the map of a phone, also when the finger missed it by its own width.
 */
const STEP = 3

/** Tells if a tap can mean one place. A saved map can end before the streets. */
export const isNear = (map: MapLibreMap): boolean =>
  map.getZoom() >= Math.min(NEAR_ZOOM, map.getMaxZoom())

export function comeCloser(map: MapLibreMap, { lng, lat }: Point): void {
  map.easeTo(
    {
      center: [lng, lat],
      zoom: Math.min(map.getZoom() + STEP, map.getMaxZoom()),
      duration: cameraDuration('travel'),
    },
    PERSON_MOVE,
  )
}
