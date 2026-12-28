import type { SavedMap } from '@/domains/map/services/saved-map'
import { formatDistanceM, haversineKm } from '@/domains/map/utils/geo'
import { pointOf, type Point } from '@/shared/point'

export interface BoxSize {
  readonly width: number
  readonly height: number
}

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
const SIDE_SPACE = 65
const SPACE_BELOW = 26
const SPACE_ABOVE_NEXT = 42
const SPACE_ABOVE_NOW = 30
/** The head of the pin is above its point, so the point stands a little low. */
const ALONE: Pixel = { x: 0, y: 12 }

/** Chooses the part of the world for a box of this size. */
export function smallMapView(
  nextPlace: MaybePlace | undefined,
  currentPlace: MaybePlace | undefined,
  size: BoxSize,
): SmallMapView | undefined {
  const next = pointOf(nextPlace)
  if (!next) return undefined
  const now = pointOf(currentPlace)
  const zoom = streetZoom(next.lat, size.width)
  const both = now && viewOfTwo(next, now, size, zoom)
  return both ?? { center: moved(next, ALONE, zoom), zoom, next: ALONE }
}

/** Decides where the picture of the box comes from. */
export function planSmallMap(
  nextPlace: MaybePlace | undefined,
  currentPlace: MaybePlace | undefined,
  size: BoxSize,
  saved: SavedMap | null,
  online: boolean,
): SmallMapPlan | undefined {
  const view = smallMapView(nextPlace, currentPlace, size)
  if (!view) return undefined
  if (saved && covers(saved, view, size)) {
    return { view, source: { kind: 'saved', map: saved } }
  }
  if (online) return { view, source: { kind: 'online' } }

  const alone = smallMapView(nextPlace, undefined, size)
  return saved && alone && covers(saved, alone, size)
    ? { view: alone, source: { kind: 'saved', map: saved } }
    : { view, source: { kind: 'paper' } }
}

/** The names of the map tiles that a view needs, such as `14/7775/6279`. */
export function tilesOfView(
  { center, zoom }: SmallMapView,
  { width, height }: BoxSize,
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
    range(middle.y, height / 2).map(
      (y) => `${z}/${((x % count) + count) % count}/${y}`,
    ),
  )
}

function covers(saved: SavedMap, view: SmallMapView, size: BoxSize): boolean {
  const available = new Set(saved.tiles)
  return tilesOfView(view, size, saved.maxZoom).every((key) =>
    available.has(key),
  )
}

function viewOfTwo(
  next: Point,
  now: Point,
  { width, height }: BoxSize,
  largestZoom: number,
): SmallMapView | undefined {
  const km = haversineKm(next, now)
  if (km < SAME_PLACE_KM) return undefined
  const a = toWorld(next)
  const b = toWorld(now)
  // The short way around the world can cross the date line.
  const right = b.x - a.x - Math.round(b.x - a.x)
  const down = b.y - a.y

  const above = down < 0 ? SPACE_ABOVE_NOW : SPACE_ABOVE_NEXT
  const highest = above - height / 2
  const lowest = height / 2 - SPACE_BELOW
  const zoom = Math.min(
    largestZoom,
    Math.log2((width - 2 * SIDE_SPACE) / Math.abs(right) / TILE_PX),
    Math.log2((lowest - highest) / Math.abs(down) / TILE_PX),
  )
  if (zoom < SMALLEST_ZOOM) return undefined

  const scale = TILE_PX * 2 ** zoom
  const middleY = (lowest + highest) / 2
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

const ROUND_LENGTHS_M = [50, 100, 200, 500, 1000, 2000, 5000, 10_000]
const LONGEST_SCALE_PX = 96

/** The scale in the margin: a round length, and its width on the screen. */
export function scaleOf({ center, zoom }: SmallMapView): {
  readonly text: string
  readonly width: number
} {
  const around = EARTH_AROUND_M * Math.cos((center.lat * Math.PI) / 180)
  const pixels = (TILE_PX * 2 ** zoom) / around
  const metres =
    ROUND_LENGTHS_M.findLast((length) => length * pixels <= LONGEST_SCALE_PX) ??
    ROUND_LENGTHS_M[0]
  return {
    text: metres < 1000 ? `${metres} m` : `${metres / 1000} km`,
    width: Math.round(metres * pixels),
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
