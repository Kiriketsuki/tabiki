export interface StripCamera {
  readonly center: [number, number]
  readonly zoom: number
  readonly bearing: number
}

interface StripBox {
  readonly width: number
  readonly height: number
}

const TILE_PX = 512
const MAX_ZOOM = 15
const TURN_STEP_DEG = 15
/** A turned map asks more of the reader, so it must show the way much larger. */
const TURN_GAIN_ZOOM = 0.5
/** A number and its symbol need this space beside a place. */
const SIDE_PX = 28
const END_PX = 48
const SMALLEST_SPACE_PX = 24

const toWorld = ([lng, lat]: readonly [number, number]) => {
  const sin = Math.sin((lat * Math.PI) / 180)
  return {
    x: lng / 360 + 0.5,
    y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI),
  }
}

const toLngLat = (x: number, y: number): [number, number] => [
  (x - 0.5) * 360,
  (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
]

/**
 * Fits the way of one day into a tall and narrow frame. A road map in a strip
 * turns with the way, so the map turns when that shows the way much larger.
 */
export function stripCamera(
  places: readonly (readonly [number, number])[],
  { width, height }: StripBox,
): StripCamera | null {
  if (places.length === 0 || width <= 0 || height <= 0) return null
  const points = places.map(toWorld)
  const across = Math.max(SMALLEST_SPACE_PX, width - 2 * SIDE_PX)
  const along = Math.max(SMALLEST_SPACE_PX, height - 2 * END_PX)

  const fitAt = (bearing: number): StripCamera => {
    const angle = (bearing * Math.PI) / 180
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const turned = points.map(({ x, y }) => ({
      x: x * cos + y * sin,
      y: y * cos - x * sin,
    }))
    const xs = turned.map(({ x }) => x)
    const ys = turned.map(({ y }) => y)
    const left = Math.min(...xs)
    const top = Math.min(...ys)
    const wide = Math.max(...xs) - left
    const tall = Math.max(...ys) - top
    const scale = Math.min(across / wide, along / tall)
    const middleX = left + wide / 2
    const middleY = top + tall / 2
    return {
      bearing,
      zoom: Math.min(MAX_ZOOM, Math.log2(scale / TILE_PX)),
      center: toLngLat(
        middleX * cos - middleY * sin,
        middleX * sin + middleY * cos,
      ),
    }
  }

  const north = fitAt(0)
  let best = north
  for (let turn = TURN_STEP_DEG; turn <= 90; turn += TURN_STEP_DEG) {
    for (const bearing of [turn, -turn]) {
      const camera = fitAt(bearing)
      if (camera.zoom > best.zoom) best = camera
    }
  }
  return best.zoom - north.zoom >= TURN_GAIN_ZOOM ? best : north
}
