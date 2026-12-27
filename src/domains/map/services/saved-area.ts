export const MAX_TILES = 3000
export const OVERVIEW_ZOOM = 9
const MAX_LAT = 85.05112878
const RAD = Math.PI / 180

export type Stop = Readonly<{ lat: number; lng: number }>
type DayStops = {
  readonly items: readonly { id: string; location?: Partial<Stop> }[]
}
export type SavedArea = ReturnType<typeof selectArea>

export function validStop(point?: Partial<Stop>): point is Stop {
  return (
    !!point &&
    typeof point.lat === 'number' &&
    Math.abs(point.lat) <= 90 &&
    typeof point.lng === 'number' &&
    Math.abs(point.lng) <= 180
  )
}

function clamp(lat: number) {
  return Math.max(-MAX_LAT, Math.min(MAX_LAT, lat))
}

function row(lat: number, n: number) {
  const y = (1 - Math.asinh(Math.tan(clamp(lat) * RAD)) / Math.PI) / 2
  return Math.min(n - 1, Math.max(0, Math.floor(n * y)))
}

// Exclude the widest empty arc so a crossing can extend beyond 180 degrees.
function overview(points: readonly Stop[]) {
  const sorted = points.map((p) => p.lng).sort((a, b) => a - b)
  let west = sorted[0],
    east = sorted[sorted.length - 1]
  let gap = 360 - east + west
  for (let i = 1; i < sorted.length; i++) {
    const width = sorted[i] - sorted[i - 1]
    if (width > gap) {
      gap = width
      west = sorted[i]
      east = sorted[i - 1] + 360
    }
  }
  const north = points.reduce((v, p) => Math.max(v, p.lat), -90)
  const south = points.reduce((v, p) => Math.min(v, p.lat), 90)
  return { west, east, north, south }
}

export function selectArea(
  days: readonly DayStops[],
  pins: readonly Stop[] = [],
  destinations: readonly Stop[] = [],
  maxZoom: 13 | 14 = 14,
) {
  const missing: string[] = []
  const unique = new Map<string, Stop>()
  function add({ lat, lng }: Stop) {
    unique.set(`${lat},${lng}`, { lat, lng })
  }
  let fallback = !days.length && !pins.length
  for (const day of days) {
    let located = false
    for (const item of day.items) {
      if (validStop(item.location)) {
        add(item.location)
        located = true
      } else missing.push(item.id)
    }
    if (!located) fallback = true
  }
  pins.filter(validStop).forEach(add)
  const stops = [...unique.values()]
  const points = fallback
    ? [...stops, ...destinations.filter(validStop)]
    : stops
  const keys = new Set<string>()

  function rectangle(
    z: number,
    { west, east, north, south }: ReturnType<typeof overview>,
    pad = 0,
  ) {
    const n = 2 ** z
    const left = Math.floor(((west + 180) / 360) * n) - pad
    const right = Math.min(
      left + n - 1,
      Math.floor(((east + 180) / 360) * n) + pad,
    )
    const top = Math.max(0, row(north, n) - pad)
    const bottom = Math.min(n - 1, row(south, n) + pad)
    for (let x = left; x <= right; x++) {
      for (let y = top; y <= bottom; y++) {
        keys.add(`${z}/${((x % n) + n) % n}/${y}`)
        if (keys.size > MAX_TILES) return
      }
    }
  }

  if (points.length) {
    const bounds = overview(points)
    for (let z = 0; z <= OVERVIEW_ZOOM && keys.size <= MAX_TILES; z++) {
      rectangle(z, bounds, z >= 6 ? 1 : 0)
    }
  }
  const dy = 2 / 111.32
  for (const { lat, lng } of stops) {
    if (keys.size > MAX_TILES) break
    const dx = dy / Math.cos(clamp(lat) * RAD)
    for (let z = 10; z <= maxZoom && keys.size <= MAX_TILES; z++) {
      rectangle(z, {
        west: lng - dx,
        east: lng + dx,
        north: lat + dy,
        south: lat - dy,
      })
    }
  }

  // Use the Portugal measurements for each preset. Large plans stop at the first excess tile.
  const [count, download, storage] =
    maxZoom === 14 ? [224, 20663735, 33697308] : [141, 11220000, 18100000]
  return {
    tiles: [...keys],
    maxZoom,
    stops,
    missing,
    tooLarge: keys.size > MAX_TILES,
    downloadBytes: Math.round((keys.size * download) / count),
    storageBytes: Math.round((keys.size * storage) / count),
  }
}
