import { describe, expect, it } from 'vitest'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { Geometry } from 'geojson'
import { findTapTarget } from '@/domains/map/utils/tap-target'
import { offsetAboveGroup } from '@/domains/map/utils/stop-groups'

const LAYERS = { stops: ['stops'], routes: ['routes'] }
const stop = (x: number, y: number): Geometry => ({
  type: 'Point',
  coordinates: [x, y],
})
const ROUTE: Geometry = {
  type: 'LineString',
  coordinates: [
    [0, 100],
    [200, 100],
  ],
}

/** Uses screen points as coordinates, so each number below is a pixel. */
function mapWith(stops: Geometry[], routes: Geometry[]): MapLibreMap {
  return {
    getLayer: () => ({}),
    project: ([x, y]: [number, number]) => ({ x, y }),
    queryRenderedFeatures: (_box: unknown, { layers }: { layers: string[] }) =>
      (layers[0] === 'stops' ? stops : routes).map((geometry) => ({
        geometry,
      })),
  } as unknown as MapLibreMap
}

describe('findTapTarget', () => {
  it('takes the nearest of two stops', () => {
    const map = mapWith([stop(100, 100), stop(130, 100)], [])
    expect(findTapTarget(map, { x: 118, y: 100 }, LAYERS)).toEqual({
      kind: 'stop',
      point: { x: 130, y: 100 },
    })
  })

  it('prefers a stop to a nearer route', () => {
    const map = mapWith([stop(100, 100)], [ROUTE])
    const target = findTapTarget(map, { x: 115, y: 101 }, LAYERS)
    expect(target?.kind).toBe('stop')
  })

  it('finds the printed number beside an address shared by two stops', () => {
    const map = mapWith([], [])
    map.queryRenderedFeatures = (() => [
      {
        geometry: stop(24, 24),
        properties: { itemId: 'tram-ride', shiftX: 48, shiftY: 10 },
      },
    ]) as unknown as MapLibreMap['queryRenderedFeatures']
    expect(findTapTarget(map, { x: 72, y: 58 }, LAYERS)).toEqual({
      kind: 'stop',
      point: { x: 72, y: 34 },
    })
  })

  it('takes the nearest point of a route beside the tap', () => {
    const map = mapWith([], [ROUTE])
    expect(findTapTarget(map, { x: 60, y: 120 }, LAYERS)).toEqual({
      kind: 'route',
      point: { x: 60, y: 100 },
    })
  })

  it('finds nothing more than 24px away', () => {
    const map = mapWith([stop(100, 100)], [ROUTE])
    expect(findTapTarget(map, { x: 100, y: 125 }, LAYERS)).toBeNull()
    // The corner of the search box is about 34px away.
    expect(
      findTapTarget(mapWith([stop(0, 0)], []), { x: 24, y: 24 }, LAYERS),
    ).toBeNull()
  })
})

describe('offsetAboveGroup', () => {
  const GROUP = { x: 100, y: 100, radius: 20 }

  it('puts the marker on top of the group that it covers', () => {
    expect(offsetAboveGroup({ x: 104, y: 106 }, [GROUP])).toEqual([-4, -26])
  })

  it('leaves a marker beside a group in its place', () => {
    expect(offsetAboveGroup({ x: 160, y: 100 }, [GROUP])).toEqual([0, 0])
  })
})
