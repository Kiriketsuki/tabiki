import type { MapCorner } from '@/domains/map/stores/use-map-core'
import type { ScreenPoint } from './tap-target'

interface Stop extends ScreenPoint {
  readonly id: string
  readonly next: boolean
}
export interface MapSpace {
  readonly width: number
  readonly height: number
  readonly creditHeight?: number
  readonly corner?: MapCorner | null
  /** The marks are numbers without a sign, so they are smaller. */
  readonly isPlain?: boolean
}

/** The room of one mark, and the way from its middle to its number. */
const sizesOf = ({ isPlain = false }: MapSpace) => {
  const target = isPlain ? 36 : 48
  const ringHalf = isPlain ? 24 : 34
  return {
    target,
    halfWidth: (stop: Stop) => (stop.next ? ringHalf : target / 2),
    numberInset: (stop: Stop) => (isPlain ? 0 : stop.next ? 12 : 10),
  }
}

interface Placement extends ScreenPoint {
  /** The last available slot can open a further page of stops. */
  readonly group?: readonly string[]
  readonly nextPage?: number
}

// Tight strips may have room for fewer marks than stops. Keep the loop on
// each page and reserve one target for the stops that are out of sight.
function fitRows(stops: readonly Stop[], space: MapSpace, page: number) {
  const { width, height, creditHeight = 0, corner } = space
  const { target, halfWidth, numberInset } = sizesOf(space)
  const columns = Math.floor(width / target)
  const rows = Math.floor((height - creditHeight) / target)
  const cells: ScreenPoint[] = []
  for (let row = 0; row < rows; row++) {
    const y = (height - creditHeight) / 2 + (row - (rows - 1) / 2) * target
    for (let column = 0; column < columns; column++) {
      const x = width / 2 + (column - (columns - 1) / 2) * target
      if (
        !corner ||
        x - target / 2 >= corner.rightPx ||
        y - target / 2 >= corner.bottomPx
      )
        cells.push({ x, y })
    }
  }
  const placed = new Map<string, Placement>()
  function take(stop: Stop, group?: readonly string[], nextPage?: number) {
    const half = halfWidth(stop)
    const ideal = stop.x + numberInset(stop)
    let best: ScreenPoint | undefined
    let distance = Infinity
    for (const cell of cells) {
      const x = Math.min(width - half, Math.max(half, cell.x))
      const y = cell.y
      if (
        corner &&
        x - half < corner.rightPx &&
        y - target / 2 < corner.bottomPx
      )
        continue
      const d = (x - ideal) ** 2 + (y - stop.y) ** 2
      if (d < distance) {
        best = { x, y }
        distance = d
      }
    }
    if (!best) return
    const { x, y } = best
    placed.set(stop.id, { x: x - ideal, y: y - stop.y, group, nextPage })
    for (let i = cells.length - 1; i >= 0; i--) {
      if (cells[i].y === y && Math.abs(cells[i].x - x) < half + target / 2)
        cells.splice(i, 1)
    }
  }
  const ring = stops[0]?.next
  if (ring) take(stops[0])
  const rest = stops.slice(placed.size)
  if (rest.length <= cells.length) {
    for (const stop of rest) take(stop)
    return placed
  }
  const size = cells.length - 1
  if (size < 1) {
    // A sheet can leave just a single target. Its stack opens one card per tap.
    const first = stops[page % stops.length]
    const cell = cells[0] ?? { x: width / 2, y: (height - creditHeight) / 2 }
    placed.clear()
    placed.set(first.id, {
      x: cell.x - first.x - numberInset(first),
      y: cell.y - first.y,
      group: stops.map((s) => s.id),
      nextPage: (page + 1) % stops.length,
    })
    return placed
  }
  const pages = Math.ceil(rest.length / size)
  const start = (page % pages) * size
  const others = rest.filter((_, i) => i < start || i >= start + size)
  for (const stop of rest.slice(start, start + size)) take(stop)
  take(
    others[0],
    others.map((stop) => stop.id),
    (page + 1) % pages,
  )
  return placed
}

/** Offset each number from its true address. Keep the whole mark above the credit. */
export function placeNumbers(
  stops: readonly Stop[],
  space: MapSpace,
  page = 0,
): Map<string, Placement> {
  const { width, height, corner, creditHeight = 0 } = space
  const { target, halfWidth, numberInset } = sizesOf(space)
  const placed = new Map<string, Placement>()
  const taken: { x: number; y: number; half: number }[] = []
  const visible = stops.filter(
    ({ x, y }) => x >= 0 && x <= width && y >= 0 && y <= height,
  )
  // Give the ring first choice. Preserve itinerary order among the others.
  const ordered = visible.sort((a, b) => Number(b.next) - Number(a.next))
  const capacity =
    Math.floor(width / target) * Math.floor((height - creditHeight) / target)
  if (ordered.length > 0 && (ordered.length > capacity || page > 0))
    return fitRows(ordered, space, page)
  for (const stop of ordered) {
    const half = halfWidth(stop)
    const shift = numberInset(stop)
    const origin = stop.x + shift
    const left = half,
      right = Math.max(half, width - half)
    const top = target / 2,
      bottom = Math.max(top, height - creditHeight - top)
    const clamp = (n: number, min: number, max: number) =>
      Math.min(max, Math.max(min, n))
    const startX = clamp(origin, left, right)
    const startY = clamp(stop.y, top, bottom)
    const fits = (x: number, y: number) =>
      (!corner || x - half >= corner.rightPx || y - top >= corner.bottomPx) &&
      !taken.some(
        (p) => Math.abs(p.x - x) < p.half + half && Math.abs(p.y - y) < target,
      )
    const shared =
      !stop.next &&
      visible.some(
        (s) => s !== stop && Math.hypot(s.x - stop.x, s.y - stop.y) < 12,
      )
    let best: ScreenPoint | undefined
    let score = Infinity
    function tryPoint(x: number, y: number) {
      const cost = ((shared ? stop.x : origin) - x) ** 2 + (stop.y - y) ** 2
      if (cost >= score || !fits(x, y)) return
      // Leave a dot at a shared address so both lines have an end.
      if (
        shared &&
        Math.abs(x - stop.x) < half + 2 &&
        Math.abs(y - startY) < (width < height ? target / 2 : target)
      )
        return
      score = cost
      best = { x, y }
    }
    tryPoint(startX, startY)
    if (!best) {
      const columns = [startX, left, right]
      const rows = [startY, top, bottom]
      if (shared) {
        if (width < height) rows.push(stop.y - top, stop.y + top)
        columns.push(stop.x - half - 3, stop.x + half + 3)
      }
      if (corner) {
        columns.push(corner.rightPx + half)
        rows.push(corner.bottomPx + top)
      }
      for (const p of taken) {
        columns.push(p.x - p.half - half, p.x + p.half + half)
        rows.push(p.y - target, p.y + target)
      }
      for (const x of new Set(columns))
        if (x >= left && x <= right)
          for (const y of new Set(rows))
            if (y >= top && y <= bottom) tryPoint(x, y)
    }
    if (!best) return fitRows(ordered, space, page)
    const position = best
    taken.push({ ...position, half })
    placed.set(stop.id, {
      x: position.x - shift - stop.x,
      y: position.y - stop.y,
    })
  }
  return placed
}
