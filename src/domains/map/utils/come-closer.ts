import type { Map as MapLibreMap } from 'maplibre-gl'
import { cameraDuration } from '@/shared/motion'
import type { Point } from '@/shared/point'
import { PERSON_MOVE } from './person-move'

/** The map of a phone then shows one city and the land around it. */
export const CITY_ZOOM = 8
/** The map then shows single streets. */
export const STREET_ZOOM = 14
/**
 * Two levels make the map four times larger. The map of a trip can be only 200 pixels
 * high, and a place that the finger missed by 20 pixels is then still in sight.
 */
const STEP = 2

/** A saved map can end before the wanted zoom, and it then never gets closer. */
export const isNear = (map: MapLibreMap, zoom: number): boolean =>
  map.getZoom() >= Math.min(zoom, map.getMaxZoom())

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
