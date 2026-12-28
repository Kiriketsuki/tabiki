import type { Map as MapLibreMap } from 'maplibre-gl'
import { CLUSTER_LAYER_ID } from '@/domains/map/utils/layer-ids'
import type { ScreenPoint } from '@/domains/map/utils/tap-target'

export interface StopGroup extends ScreenPoint {
  readonly radius: number
}

/** Radius of a group of stops: from 1, from 10 and from 25 stops. */
export const CLUSTER_RADII_PX = [16, 20, 26] as const

const MARKER_HEIGHT_PX = 16
const NO_OFFSET: [number, number] = [0, 0]

function clusterRadiusPx(stopCount: number): number {
  const [small, medium, large] = CLUSTER_RADII_PX
  if (stopCount >= 25) return large
  return stopCount >= 10 ? medium : small
}

export function visibleStopGroups(map: MapLibreMap): StopGroup[] {
  if (!map.getLayer(CLUSTER_LAYER_ID)) return []
  return map
    .queryRenderedFeatures({ layers: [CLUSTER_LAYER_ID] })
    .flatMap(({ geometry, properties }) => {
      if (geometry.type !== 'Point') return []
      const [lng, lat] = geometry.coordinates
      const { x, y } = map.project([lng, lat])
      return [
        {
          x: x + Number(properties.shiftX ?? 0),
          y: y + Number(properties.shiftY ?? 0),
          radius: clusterRadiusPx(
            Number(properties.overflowCount ?? properties.point_count),
          ),
        },
      ]
    })
}

/** Moves the tip of a marker to the top of the group that it would cover. */
export function offsetAboveGroup(
  tip: ScreenPoint,
  groups: readonly StopGroup[],
): [number, number] {
  const covered = groups.find(({ x, y, radius }) => {
    const middleY = tip.y - MARKER_HEIGHT_PX / 2
    const reach = radius + MARKER_HEIGHT_PX / 2
    return Math.hypot(tip.x - x, middleY - y) < reach
  })
  if (!covered) return NO_OFFSET
  return [covered.x - tip.x, covered.y - covered.radius - tip.y]
}
