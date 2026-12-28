import type { Point } from '@/shared/point'
import type { SavedMap } from './services/saved-map'

/** Says if the saved map has the streets at this place, for this zoom. */
export function hasStreetsAt(
  { tiles, maxZoom }: Pick<SavedMap, 'tiles' | 'maxZoom'>,
  { lat, lng }: Point,
  zoom: number,
): boolean {
  const z = Math.max(0, Math.min(Math.floor(zoom), maxZoom))
  const count = 2 ** z
  const angle = (lat * Math.PI) / 180
  const x = Math.floor(((lng + 180) / 360) * count)
  const y = Math.floor(
    ((1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2) * count,
  )
  return tiles.includes(`${z}/${((x % count) + count) % count}/${y}`)
}
