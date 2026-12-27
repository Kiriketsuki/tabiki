import { PERSON_MOVE } from '@/domains/map/utils/person-move'

export interface ZoomableMap {
  getZoom(): number
  getMinZoom(): number
  getMaxZoom(): number
  isEasing(): boolean
  easeTo(
    options: { zoom: number; duration: number },
    eventData?: object,
  ): unknown
  on(type: 'moveend', listener: () => void): unknown
}

/**
 * MapLibre starts a zoom step from the zoom that is on screen. A second tap during
 * the animation then loses part of the first step, so each step starts from the
 * last target while that animation runs.
 */
export function createSteppedZoom() {
  let pending: { map: ZoomableMap; zoom: number } | null = null
  const watched = new WeakSet<ZoomableMap>()

  return (map: ZoomableMap, delta: 1 | -1, duration: number): void => {
    if (!watched.has(map)) {
      watched.add(map)
      // Fires when this ease ends, and when a gesture or another camera move stops it.
      map.on('moveend', () => {
        pending = null
      })
    }
    const from = pending?.map === map ? pending.zoom : map.getZoom()
    const zoom = Math.min(
      Math.max(from + delta, map.getMinZoom()),
      map.getMaxZoom(),
    )
    // easeTo stops the previous ease first, which fires moveend before the assignment.
    map.easeTo({ zoom, duration }, PERSON_MOVE)
    pending = map.isEasing() ? { map, zoom } : null
  }
}
