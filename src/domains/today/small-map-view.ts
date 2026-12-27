import type { SavedMap } from '@/domains/map/services/saved-map'
import { formatDistanceM, haversineKm } from '@/domains/map/utils/geo'
import { pointOf } from './time-zones'
import type { Point } from './time-zones'

/** The box has this height from the start, so that nothing below it jumps. */
export const SMALL_MAP_HEIGHT = 130

/** Pixels from the middle of the box, to the right and down. */
export interface Pixel {
  readonly x: number
  readonly y: number
}

export interface SmallMapView {
  readonly center: Point
  readonly zoom: number
  /** The point where the pin of the next stop stands. */
  readonly next: Pixel
  /** The place of the current stop. */
  readonly now?: Pixel
  readonly distance?: string
}

export type TileSource =
  | { readonly kind: 'saved'; readonly map: SavedMap }
  | { readonly kind: 'online' }

export interface SmallMapPlan {
  readonly view: SmallMapView
  /** No signal and no saved area give `paper`: only the pins on the page. */
  readonly source: TileSource | { readonly kind: 'paper' }
}

interface MaybePlace {
  readonly lat?: number
  readonly lng?: number
}

const EARTH_AROUND_M = 40_075_016.686
const TILE_PX = 512
const WIDTH_ON_GROUND_M = 700
const SAME_PLACE_KM = 0.06
/** Below this zoom, the box shows regions and no streets. */
const SMALLEST_ZOOM = 11
const HIGHEST_TILE_ZOOM = 14

// The free space that a pin and its label need inside the box.
const HALF_HEIGHT = SMALL_MAP_HEIGHT / 2
const SIDE_SPACE = 65
const LOWEST_Y = HALF_HEIGHT - 26
const NEXT_HIGHEST_Y = 42 - HALF_HEIGHT
const NOW_HIGHEST_Y = 30 - HALF_HEIGHT
/** The head of the pin is above its point, so the point stands a little low. */
const ALONE: Pixel = { x: 0, y: 12 }

/** Chooses the part of the world for a box of this width. */
export function smallMapView(
  nextPlace: MaybePlace | undefined,
  currentPlace: MaybePlace | undefined,
  width: number,
): SmallMapView | undefined {
  const next = pointOf(nextPlace)
  if (!next) return undefined
  const now = pointOf(currentPlace)
  const zoom = streetZoom(next.lat, width)
  const both = now && viewOfTwo(next, now, width, zoom)
  return both ?? { center: moved(next, ALONE, zoom), zoom, next: ALONE }
}

/** Decides where the picture of the box comes from. */
export function planSmallMap(
  nextPlace: MaybePlace | undefined,
  currentPlace: MaybePlace | undefined,
  width: number,
  saved: SavedMap | null,
  online: boolean,
): SmallMapPlan | undefined {
  const view = smallMapView(nextPlace, currentPlace, width)
  if (!view) return undefined
  if (saved && covers(saved, view, width)) {
    return { view, source: { kind: 'saved', map: saved } }
  }
  if (online) return { view, source: { kind: 'online' } }

  const alone = smallMapView(nextPlace, undefined, width)
  return saved && alone && covers(saved, alone, width)
    ? { view: alone, source: { kind: 'saved', map: saved } }
    : { view, source: { kind: 'paper' } }
}

/** The names of the map tiles that a view needs, such as `14/7775/6279`. */
export function tilesOfView(
  { center, zoom }: SmallMapView,
  width: number,
  maxZoom: number,
): readonly string[] {
  const z = Math.min(Math.floor(zoom), maxZoom, HIGHEST_TILE_ZOOM)
  const count = 2 ** z
  const middle = toWorld(center)
  const range = (from: number, half: number): number[] => {
    const first = Math.floor((from - half / (TILE_PX * 2 ** zoom)) * count)
    const last = Math.floor((from + half / (TILE_PX * 2 ** zoom)) * count)
    return Array.from({ length: last - first + 1 }, (_, i) => first + i)
  }
  return range(middle.x, width / 2).flatMap((x) =>
    range(middle.y, HALF_HEIGHT).map(
      (y) => `${z}/${((x % count) + count) % count}/${y}`,
    ),
  )
}

function covers(saved: SavedMap, view: SmallMapView, width: number): boolean {
  const available = new Set(saved.tiles)
  return tilesOfView(view, width, saved.maxZoom).every((key) =>
    available.has(key),
  )
}

function viewOfTwo(
  next: Point,
  now: Point,
  width: number,
  largestZoom: number,
): SmallMapView | undefined {
  const km = haversineKm(next, now)
  if (km < SAME_PLACE_KM) return undefined
  const a = toWorld(next)
  const b = toWorld(now)
  // The short way around the world can cross the date line.
  const right = b.x - a.x - Math.round(b.x - a.x)
  const down = b.y - a.y

  const highest = down < 0 ? NOW_HIGHEST_Y : NEXT_HIGHEST_Y
  const zoom = Math.min(
    largestZoom,
    Math.log2((width - 2 * SIDE_SPACE) / Math.abs(right) / TILE_PX),
    Math.log2((LOWEST_Y - highest) / Math.abs(down) / TILE_PX),
  )
  if (zoom < SMALLEST_ZOOM) return undefined

  const scale = TILE_PX * 2 ** zoom
  const middleY = (LOWEST_Y + highest) / 2
  const nextPixel = {
    x: (-right * scale) / 2,
    y: middleY - (down * scale) / 2,
  }
  return {
    center: moved(next, nextPixel, zoom),
    zoom,
    next: nextPixel,
    now: { x: -nextPixel.x, y: middleY + (down * scale) / 2 },
    distance: `${formatDistanceM(km)} apart`,
  }
}

function streetZoom(lat: number, width: number): number {
  const around = EARTH_AROUND_M * Math.cos((lat * Math.PI) / 180)
  return Math.log2((around * width) / (TILE_PX * WIDTH_ON_GROUND_M))
}

/** The middle of the box when `place` stands at `pixel`. */
function moved(place: Point, pixel: Pixel, zoom: number): Point {
  const world = toWorld(place)
  const scale = TILE_PX * 2 ** zoom
  return fromWorld({
    x: world.x - pixel.x / scale,
    y: world.y - pixel.y / scale,
  })
}

/** Web Mercator, where the whole world is 1 wide and 1 high. */
function toWorld({ lat, lng }: Point): Pixel {
  const angle = (lat * Math.PI) / 180
  return {
    x: (lng + 180) / 360,
    y: (1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2,
  }
}

function fromWorld({ x, y }: Pixel): Point {
  return {
    lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
    lng: x * 360 - 180,
  }
}
