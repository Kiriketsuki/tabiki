import type { Map as MapLibreMap } from 'maplibre-gl'
import type { Geometry, Position } from 'geojson'

export interface ScreenPoint {
  readonly x: number
  readonly y: number
}

export interface TapTarget {
  readonly kind: 'stop' | 'route'
  readonly point: ScreenPoint
}

export interface TapLayers {
  readonly stops: readonly string[]
  readonly routes: readonly string[]
}

/** Half the width of a stop's 48 pixel touch target. */
export const TAP_RADIUS_PX = 24

function nearestOnSegment(
  point: ScreenPoint,
  start: ScreenPoint,
  end: ScreenPoint,
): ScreenPoint {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared === 0) return start

  const along =
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared
  const share = Math.min(1, Math.max(0, along))
  return { x: start.x + share * dx, y: start.y + share * dy }
}

function linesOf(geometry: Geometry): readonly (readonly Position[])[] {
  if (geometry.type === 'Point') return [[geometry.coordinates]]
  if (geometry.type === 'LineString') return [geometry.coordinates]
  if (geometry.type === 'MultiLineString') return geometry.coordinates
  return []
}

function nearestOnGeometry(
  map: MapLibreMap,
  geometry: Geometry,
  point: ScreenPoint,
): ScreenPoint[] {
  return linesOf(geometry).flatMap((line) => {
    const corners = line.map(([lng, lat]) => map.project([lng, lat]))
    if (corners.length === 1) return corners
    return corners
      .slice(1)
      .map((corner, index) => nearestOnSegment(point, corners[index], corner))
  })
}

function nearestInLayers(
  map: MapLibreMap,
  layerIds: readonly string[],
  point: ScreenPoint,
): ScreenPoint | null {
  const layers = layerIds.filter((id) => map.getLayer(id))
  if (layers.length === 0) return null

  const distanceTo = ({ x, y }: ScreenPoint) =>
    Math.hypot(x - point.x, y - point.y)
  const [nearest] = map
    .queryRenderedFeatures(
      [
        [point.x - TAP_RADIUS_PX, point.y - TAP_RADIUS_PX],
        [point.x + TAP_RADIUS_PX, point.y + TAP_RADIUS_PX],
      ],
      { layers },
    )
    .flatMap(({ geometry, properties }) => {
      const positions = nearestOnGeometry(map, geometry, point)
      if (geometry.type !== 'Point' || !properties?.itemId) return positions
      // A number can sit beside its address. Repeat the tap at the number.
      const dx = Number(properties.shiftX ?? 0)
      const dy = Number(properties.shiftY ?? 0)
      return positions.map(({ x, y }) => ({ x: x + dx, y: y + dy }))
    })
    .filter((candidate) => distanceTo(candidate) <= TAP_RADIUS_PX)
    .sort((left, right) => distanceTo(left) - distanceTo(right))
  return nearest ?? null
}

/** Finds what a finger meant. A stop wins over a route. */
export function findTapTarget(
  map: MapLibreMap,
  point: ScreenPoint,
  layers: TapLayers,
): TapTarget | null {
  const stop = nearestInLayers(map, layers.stops, point)
  if (stop) return { kind: 'stop', point: stop }

  const route = nearestInLayers(map, layers.routes, point)
  return route ? { kind: 'route', point: route } : null
}
