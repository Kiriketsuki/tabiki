import { mapScale } from '@/domains/map/utils/map-scale'
import { describe, expect, it } from 'vitest'
import {
  planSmallMap,
  smallMapView,
  tilesOfView,
} from '@/domains/today/small-map-view'
import type { SavedMap } from '@/domains/map/services/saved-map'
import { selectArea } from '@/domains/map/services/saved-area'

const SIZE = { width: 390, height: 130 }
const BAGS = { lat: 38.7131, lng: -9.1371 }
const LUNCH = { lat: 38.707, lng: -9.1459 }
const LISBON_STATION = { lat: 38.7139, lng: -9.1225 }
const PORTO_HOTEL = { lat: 41.1462, lng: -8.6119 }

function savedMap(...places: { lat: number; lng: number }[]): SavedMap {
  return { ...selectArea([], places), maxZoom: 14 } as unknown as SavedMap
}

/** The width of the view on the ground, in metres. */
function groundWidth(lat: number, zoom: number): number {
  const metersPerPixel =
    (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom)
  return metersPerPixel * SIZE.width
}

describe('the small map in section 1 of the design', () => {
  it('Next stop: one pin in the middle, and about 700 m from side to side', () => {
    const view = smallMapView(LUNCH, undefined, SIZE)
    expect(view?.next).toEqual({ x: 0, y: 12 })
    expect(view?.now).toBeUndefined()
    expect(view?.distance).toBeUndefined()
    expect(groundWidth(LUNCH.lat, view?.zoom ?? 0)).toBeCloseTo(700, 0)
  })

  it('During a stop: a second mark and the straight distance', () => {
    const view = smallMapView(LUNCH, BAGS, SIZE)
    expect(view?.distance).toBe('1.0 km apart')
    // Lunch is south west of the hotel.
    expect(view?.next.x).toBeLessThan(0)
    expect(view?.now?.x).toBeGreaterThan(0)
    expect(view?.now?.y).toBeLessThan(view?.next.y ?? 0)
  })

  it('Same place: one pin', () => {
    const view = smallMapView(BAGS, { ...BAGS, lat: 38.71312 }, SIZE)
    expect(view?.now).toBeUndefined()
    expect(view?.distance).toBeUndefined()
  })

  it('Far apart: only the next stop, as for the train from Lisbon to Porto', () => {
    const view = smallMapView(PORTO_HOTEL, LISBON_STATION, SIZE)
    expect(view).toEqual(smallMapView(PORTO_HOTEL, undefined, SIZE))
  })

  it.each([
    ['no place', undefined],
    ['the coordinates 0, 0', { lat: 0, lng: 0 }],
  ])('has no map when the next stop has %s', (_name, next) => {
    expect(smallMapView(next, BAGS, SIZE)).toBeUndefined()
  })
})

describe('two pins', () => {
  const height = 168
  const half = height / 2
  const directions = [0, 45, 90, 135, 180, 225, 270, 315]

  it.each(directions)(
    'keep their labels inside the box at %i degrees',
    (deg) => {
      for (const km of [0.1, 0.4, 1, 1.8]) {
        for (const width of [360, 390, 544]) {
          const angle = (deg * Math.PI) / 180
          const now = {
            lat: BAGS.lat + (Math.cos(angle) * km) / 111,
            lng: BAGS.lng + (Math.sin(angle) * km) / 87,
          }
          const view = smallMapView(BAGS, now, { width, height })
          if (!view?.now) throw new Error('Both pins must show')
          for (const { x } of [view.next, view.now]) {
            expect(Math.abs(x)).toBeLessThanOrEqual(width / 2 - 64)
          }
          expect(view.next.y).toBeGreaterThanOrEqual(-half + 41)
          expect(view.now.y).toBeGreaterThanOrEqual(-half + 29)
          expect(Math.max(view.next.y, view.now.y)).toBeLessThanOrEqual(
            half - 25,
          )
        }
      }
    },
  )

  it('takes the short way over the date line', () => {
    const view = smallMapView(
      { lat: -17.8, lng: 179.999 },
      { lat: -17.8, lng: -179.999 },
      SIZE,
    )
    expect(view?.distance).toBe('212 m apart')
    expect(view?.now?.x).toBeGreaterThan(view?.next.x ?? 0)
  })
})

describe('the tiles of a view', () => {
  it('are street tiles around the stop', () => {
    const view = smallMapView(LUNCH, undefined, SIZE)
    if (!view) throw new Error('No view')
    const tiles = tilesOfView(view, SIZE, 14)
    expect(tiles.length).toBeGreaterThan(0)
    expect(tiles.length).toBeLessThanOrEqual(4)
    expect(tiles).toContain('14/7775/6278')
  })
})

describe('where the picture comes from', () => {
  const plan = (saved: SavedMap | null, online: boolean) =>
    planSmallMap(LUNCH, BAGS, SIZE, saved, online)

  it('reads the saved map, also with a signal', () => {
    const saved = savedMap(BAGS, LUNCH)
    expect(plan(saved, true)?.source).toEqual({ kind: 'saved', map: saved })
    expect(plan(saved, false)?.source).toEqual({ kind: 'saved', map: saved })
    expect(plan(saved, false)?.view.now).toBeDefined()
  })

  it('uses the network when the saved map does not cover the view', () => {
    expect(plan(savedMap(PORTO_HOTEL), true)?.source.kind).toBe('online')
    expect(plan(null, true)?.source.kind).toBe('online')
  })

  it('is only paper without a signal and without a saved area', () => {
    expect(plan(null, false)?.source).toEqual({ kind: 'paper' })
    expect(plan(null, false)?.view).toEqual(plan(null, true)?.view)
    expect(plan(savedMap(PORTO_HOTEL), false)?.source.kind).toBe('paper')
  })

  it('shows the next stop alone when only its area is saved', () => {
    const far = { lat: 38.707, lng: -9.0859 }
    const view = smallMapView(LUNCH, undefined, SIZE)
    const saved = {
      ...savedMap(LUNCH),
      tiles: view ? tilesOfView(view, SIZE, 14) : [],
    }
    const both = planSmallMap(LUNCH, far, SIZE, saved, true)
    expect(both?.view.now).toBeDefined()
    const alone = planSmallMap(LUNCH, far, SIZE, saved, false)
    expect(alone?.view.now).toBeUndefined()
    expect(alone?.source.kind).toBe('saved')
  })
})

describe('the scale in the margin', () => {
  it.each([LUNCH, { lat: 1.29, lng: 103.85 }, { lat: 64.15, lng: -21.94 }])(
    'is a round length that fits at %o',
    (place) => {
      const view = smallMapView(place, undefined, SIZE)!
      const scale = mapScale(view.zoom, view.center.lat)!
      const metres = Number.parseInt(scale.label)
      expect([50, 100]).toContain(metres)
      // The box shows about 700 metres from side to side.
      expect(scale.widthPx / SIZE.width).toBeCloseTo(metres / 700, 1)
    },
  )
})
