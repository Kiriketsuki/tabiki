import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import {
  dayStartMs,
  itemTimeToMs,
} from '@/domains/itinerary/stores/trip-viewport-store'

const DAY_MS = 86_400_000
const DEFAULT_POINTS_PER_DAY = 18
const DEFAULT_HIT_SLOP = 16
const DEFAULT_MIN_DURATION_MS = 45 * 60_000

interface ProjectedItemBase {
  readonly item: PersistedItem
  readonly day: PersistedDay
  readonly startMs: number
  readonly endMs: number
  readonly x: number
  readonly endX: number
}

export interface WaveformPoint {
  readonly x: number
  readonly y: number
  readonly ms: number
  readonly density: number
}

export interface WaveformTick extends ProjectedItemBase {
  readonly y: number
  readonly timeRangeLabel: string
  readonly dayLabel: string
}

export interface WaveformOverlapZone {
  readonly id: string
  readonly startMs: number
  readonly endMs: number
  readonly startX: number
  readonly endX: number
  readonly areaPath: string
  readonly strokePath: string
}

export interface WaveformDayBand {
  readonly day: PersistedDay
  readonly label: string
  readonly startMs: number
  readonly endMs: number
  readonly startX: number
  readonly endX: number
  readonly dividerX: number
}

export interface WaveformModel {
  readonly width: number
  readonly height: number
  readonly baseline: number
  readonly tripStartMs: number
  readonly tripEndMs: number
  readonly tripDurationMs: number
  readonly hasWaveform: boolean
  readonly areaPath: string
  readonly strokePath: string
  readonly samplePoints: readonly WaveformPoint[]
  readonly timedItems: readonly WaveformTick[]
  readonly ticks: readonly WaveformTick[]
  readonly dayBands: readonly WaveformDayBand[]
  readonly overlapZones: readonly WaveformOverlapZone[]
  readonly xForMs: (ms: number) => number
  readonly yForMs: (ms: number) => number
  readonly msForX: (x: number) => number
  readonly findNearestItemAtMs: (
    ms: number,
    maxDistanceMs?: number,
  ) => WaveformTick | null
  readonly findNearestItemAtX: (
    x: number,
    hitSlopPx?: number,
  ) => WaveformTick | null
}

export interface BuildWaveformModelParams {
  readonly days: readonly PersistedDay[]
  readonly itemsByDayId: ReadonlyMap<string, readonly PersistedItem[]>
  readonly width: number
  readonly height: number
  readonly pointsPerDay?: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function round(value: number): number {
  return Number(value.toFixed(2))
}

function formatDisplayTime(time: string | undefined): string {
  if (!time) return 'Untimed'

  const [hourRaw, minuteRaw = '0'] = time.split(':')
  const hour = Number(hourRaw)
  const minute = Number(minuteRaw)

  if (Number.isNaN(hour) || Number.isNaN(minute)) {
    return time
  }

  const normalizedHour = ((hour % 24) + 24) % 24
  const suffix = normalizedHour >= 12 ? 'PM' : 'AM'
  const displayHour = normalizedHour % 12 || 12

  return `${displayHour}:${String(minute).padStart(2, '0')} ${suffix}`
}

export function formatTimelineTimeRange(
  item: Pick<PersistedItem, 'time_start' | 'time_end' | 'duration'>,
): string {
  if (!item.time_start) return 'Untimed'

  const startLabel = formatDisplayTime(item.time_start)

  if (item.time_end) {
    return `${startLabel} - ${formatDisplayTime(item.time_end)}`
  }

  if (typeof item.duration === 'number' && Number.isFinite(item.duration)) {
    const [hours, minutes] = item.time_start.split(':').map(Number)
    const endMinutes = hours * 60 + minutes + item.duration
    const endHour = Math.floor(endMinutes / 60)
    const endMinute = endMinutes % 60
    const endTime = `${String(endHour).padStart(2, '0')}:${String(endMinute).padStart(2, '0')}`
    return `${startLabel} - ${formatDisplayTime(endTime)}`
  }

  return startLabel
}

function sortDays(days: readonly PersistedDay[]): PersistedDay[] {
  return days.slice().sort((left, right) => left.day_number - right.day_number)
}

function sortItems(items: readonly PersistedItem[]): PersistedItem[] {
  return items.slice().sort((left, right) => {
    if (left.time_start && right.time_start) {
      if (left.time_start === right.time_start) {
        return left.sort_order - right.sort_order
      }
      return left.time_start < right.time_start ? -1 : 1
    }
    if (left.time_start) return -1
    if (right.time_start) return 1
    return left.sort_order - right.sort_order
  })
}

function resolveEndMs(
  day: PersistedDay,
  item: PersistedItem,
  startMs: number,
): number {
  const explicitEnd = itemTimeToMs(day.date, item.time_end)
  const dayEndExclusive = dayStartMs(day) + DAY_MS

  if (explicitEnd != null && explicitEnd > startMs) {
    return Math.min(explicitEnd, dayEndExclusive)
  }

  if (
    typeof item.duration === 'number' &&
    Number.isFinite(item.duration) &&
    item.duration > 0
  ) {
    return Math.min(startMs + item.duration * 60_000, dayEndExclusive)
  }

  return Math.min(startMs + DEFAULT_MIN_DURATION_MS, dayEndExclusive)
}

function buildProjectedItems(
  days: readonly PersistedDay[],
  itemsByDayId: ReadonlyMap<string, readonly PersistedItem[]>,
  xForMs: (ms: number) => number,
): ProjectedItemBase[] {
  const projected: ProjectedItemBase[] = []

  for (const day of sortDays(days)) {
    const items = sortItems(itemsByDayId.get(day.id) ?? [])

    for (const item of items) {
      const startMs = itemTimeToMs(day.date, item.time_start)
      if (startMs == null) continue

      const endMs = resolveEndMs(day, item, startMs)
      projected.push({
        item,
        day,
        startMs,
        endMs,
        x: xForMs(startMs),
        endX: xForMs(endMs),
      })
    }
  }

  // Sort by startMs so densityForMs can break early on items past its bucket
  projected.sort((a, b) => a.startMs - b.startMs)

  return projected
}

function buildAnchorTimes(
  tripStartMs: number,
  tripEndMs: number,
  projectedItems: readonly ProjectedItemBase[],
  dayBands: readonly WaveformDayBand[],
  pointsPerDay: number,
): number[] {
  const anchors = new Set<number>([tripStartMs, tripEndMs])
  const sampleCount = Math.max(dayBands.length * pointsPerDay, 2)

  for (let index = 0; index <= sampleCount; index += 1) {
    const ratio = index / sampleCount
    anchors.add(round(tripStartMs + (tripEndMs - tripStartMs) * ratio))
  }

  for (const band of dayBands) {
    anchors.add(band.startMs)
    anchors.add(band.endMs)
  }

  for (const item of projectedItems) {
    anchors.add(item.startMs)
    anchors.add(item.endMs)
  }

  return [...anchors]
    .map((value) => clamp(value, tripStartMs, tripEndMs))
    .sort((left, right) => left - right)
}

/**
 * Compute activity density at a given millisecond.
 *
 * Expects `items` sorted by `startMs` ascending so that we can break early
 * once items start beyond the influence radius (`ms + bucketMs`).
 */
function densityForMs(
  ms: number,
  bucketMs: number,
  items: readonly ProjectedItemBase[],
): number {
  const bucketStart = ms - bucketMs / 2
  const bucketEnd = ms + bucketMs / 2
  const bucketSpan = Math.max(bucketEnd - bucketStart, 1)
  const influenceEnd = ms + bucketMs

  let occupancy = 0
  let concurrent = 0
  let startBoost = 0

  for (const item of items) {
    // Items are sorted by startMs — once past the influence radius, no
    // further items can contribute to overlap, concurrency, or startBoost.
    if (item.startMs > influenceEnd) break

    const overlap = Math.max(
      0,
      Math.min(item.endMs, bucketEnd) - Math.max(item.startMs, bucketStart),
    )

    if (overlap > 0) {
      occupancy += overlap / bucketSpan
    }

    if (item.startMs <= ms && item.endMs > ms) {
      concurrent += 1
    }

    const distance = Math.abs(item.startMs - ms)
    if (distance < bucketMs) {
      startBoost += 1 - distance / bucketMs
    }
  }

  return occupancy * 1.5 + concurrent * 0.9 + startBoost * 0.35
}

function buildSamplePoints(params: {
  readonly anchorTimes: readonly number[]
  readonly projectedItems: readonly ProjectedItemBase[]
  readonly tripStartMs: number
  readonly tripDurationMs: number
  readonly width: number
  readonly height: number
  readonly pointsPerDay: number
}): WaveformPoint[] {
  const baseline = round(Math.max(params.height - 10, 12))
  const topPadding = 8
  const usableHeight = Math.max(baseline - topPadding, 1)
  const bucketMs = DAY_MS / Math.max(params.pointsPerDay, 1)

  return params.anchorTimes.map((ms) => {
    const density = densityForMs(ms, bucketMs, params.projectedItems)
    const normalizedDensity = density <= 0.05 ? 0 : Math.min(density / 3.2, 1)
    const x = round(
      ((ms - params.tripStartMs) / Math.max(params.tripDurationMs, 1)) *
        params.width,
    )
    const y = round(baseline - usableHeight * normalizedDensity)

    return {
      x,
      y,
      ms,
      density: round(density),
    }
  })
}

function buildSmoothCurveCommands(points: readonly WaveformPoint[]): string[] {
  if (points.length < 2) return []

  const commands: string[] = []

  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]
    const current = points[index]
    const controlX = round((previous.x + current.x) / 2)
    commands.push(
      `C ${controlX} ${previous.y} ${controlX} ${current.y} ${current.x} ${current.y}`,
    )
  }

  return commands
}

function buildPaths(
  points: readonly WaveformPoint[],
  baseline: number,
  width: number,
): { strokePath: string; areaPath: string } {
  if (points.length === 0) {
    return {
      strokePath: '',
      areaPath: `M 0 ${baseline} L ${width} ${baseline} Z`,
    }
  }

  const commands = buildSmoothCurveCommands(points)
  const curve = commands.length > 0 ? ` ${commands.join(' ')}` : ''

  return {
    strokePath: `M ${points[0].x} ${points[0].y}${curve}`,
    areaPath: `M 0 ${baseline} L ${points[0].x} ${points[0].y}${curve} L ${width} ${baseline} Z`,
  }
}

function interpolateY(
  points: readonly WaveformPoint[],
  x: number,
  fallbackY: number,
): number {
  if (points.length === 0) return fallbackY
  if (x <= points[0].x) return points[0].y
  if (x >= points[points.length - 1].x) return points[points.length - 1].y

  let low = 0
  let high = points.length - 1

  while (high - low > 1) {
    const mid = (low + high) >>> 1
    if (points[mid].x <= x) {
      low = mid
    } else {
      high = mid
    }
  }

  const previous = points[low]
  const current = points[high]
  const span = current.x - previous.x

  if (span <= 0) {
    return current.y
  }

  const ratio = (x - previous.x) / span
  return round(previous.y + (current.y - previous.y) * ratio)
}

function buildDayBands(
  days: readonly PersistedDay[],
  xForMs: (ms: number) => number,
): WaveformDayBand[] {
  return sortDays(days).map((day) => {
    const startMs = dayStartMs(day)
    const endMs = startMs + DAY_MS

    return {
      day,
      label: `Day ${day.day_number}`,
      startMs,
      endMs,
      startX: xForMs(startMs),
      endX: xForMs(endMs),
      dividerX: xForMs(endMs),
    }
  })
}

function buildTicks(
  projectedItems: readonly ProjectedItemBase[],
  points: readonly WaveformPoint[],
  baseline: number,
): WaveformTick[] {
  return projectedItems.map((projected) => ({
    ...projected,
    y: interpolateY(points, projected.x, baseline),
    timeRangeLabel: formatTimelineTimeRange(projected.item),
    dayLabel: `Day ${projected.day.day_number}`,
  }))
}

function buildOverlapIntervals(
  days: readonly PersistedDay[],
  itemsByDayId: ReadonlyMap<string, readonly PersistedItem[]>,
): Array<{
  readonly id: string
  readonly startMs: number
  readonly endMs: number
}> {
  const intervals: Array<{
    readonly id: string
    readonly startMs: number
    readonly endMs: number
  }> = []

  for (const day of sortDays(days)) {
    const deltas = new Map<number, number>()

    for (const item of itemsByDayId.get(day.id) ?? []) {
      const startMs = itemTimeToMs(day.date, item.time_start)
      if (startMs == null) continue

      const endMs = resolveEndMs(day, item, startMs)
      deltas.set(startMs, (deltas.get(startMs) ?? 0) + 1)
      deltas.set(endMs, (deltas.get(endMs) ?? 0) - 1)
    }

    let activeCount = 0
    let previousMs: number | null = null
    let overlapIndex = 0

    for (const ms of [...deltas.keys()].sort((left, right) => left - right)) {
      if (previousMs != null && ms > previousMs && activeCount >= 2) {
        intervals.push({
          id: `${day.id}:overlap:${overlapIndex}`,
          startMs: previousMs,
          endMs: ms,
        })
        overlapIndex += 1
      }

      activeCount += deltas.get(ms) ?? 0
      previousMs = ms
    }
  }

  return intervals
}

function slicePoints(
  points: readonly WaveformPoint[],
  startX: number,
  endX: number,
  baseline: number,
): WaveformPoint[] {
  const middle = points.filter((point) => point.x > startX && point.x < endX)

  return [
    {
      x: round(startX),
      y: interpolateY(points, startX, baseline),
      ms: 0,
      density: 0,
    },
    ...middle,
    {
      x: round(endX),
      y: interpolateY(points, endX, baseline),
      ms: 0,
      density: 0,
    },
  ]
}

function buildLineSegmentPath(points: readonly WaveformPoint[]): string {
  if (points.length === 0) return ''

  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ')
}

function buildOverlapZones(params: {
  readonly overlapIntervals: readonly {
    readonly id: string
    readonly startMs: number
    readonly endMs: number
  }[]
  readonly points: readonly WaveformPoint[]
  readonly baseline: number
  readonly xForMs: (ms: number) => number
}): WaveformOverlapZone[] {
  return params.overlapIntervals.map((interval) => {
    const startX = params.xForMs(interval.startMs)
    const endX = params.xForMs(interval.endMs)
    const segmentPoints = slicePoints(
      params.points,
      startX,
      endX,
      params.baseline,
    )
    const strokePath = buildLineSegmentPath(segmentPoints)
    const lineTail = segmentPoints
      .slice(1)
      .map((point) => `L ${point.x} ${point.y}`)
      .join(' ')

    return {
      id: interval.id,
      startMs: interval.startMs,
      endMs: interval.endMs,
      startX,
      endX,
      areaPath: `M ${startX} ${params.baseline} L ${segmentPoints[0].x} ${segmentPoints[0].y}${lineTail ? ` ${lineTail}` : ''} L ${endX} ${params.baseline} Z`,
      strokePath,
    }
  })
}

function buildEmptyModel(width: number, height: number): WaveformModel {
  const baseline = Math.max(height - 10, 12)

  return {
    width,
    height,
    baseline,
    tripStartMs: 0,
    tripEndMs: 0,
    tripDurationMs: 0,
    hasWaveform: false,
    areaPath: '',
    strokePath: '',
    samplePoints: [],
    timedItems: [],
    ticks: [],
    dayBands: [],
    overlapZones: [],
    xForMs: () => 0,
    yForMs: () => baseline,
    msForX: () => 0,
    findNearestItemAtMs: () => null,
    findNearestItemAtX: () => null,
  }
}

export function buildWaveformModel(
  params: BuildWaveformModelParams,
): WaveformModel {
  const sortedDays = sortDays(params.days)
  const width = round(Math.max(params.width, 0))
  const height = round(Math.max(params.height, 0))

  if (sortedDays.length === 0 || width <= 0 || height <= 0) {
    return buildEmptyModel(width, height)
  }

  const tripStartMs = dayStartMs(sortedDays[0])
  const tripEndMs = dayStartMs(sortedDays[sortedDays.length - 1]) + DAY_MS
  const tripDurationMs = Math.max(tripEndMs - tripStartMs, 1)
  const xForMs = (ms: number) =>
    round(
      ((clamp(ms, tripStartMs, tripEndMs) - tripStartMs) / tripDurationMs) *
        width,
    )
  const dayBands = buildDayBands(sortedDays, xForMs)
  const projectedItems = buildProjectedItems(
    sortedDays,
    params.itemsByDayId,
    xForMs,
  )

  if (projectedItems.length === 0) {
    return {
      ...buildEmptyModel(width, height),
      width,
      height,
      baseline: Math.max(height - 10, 12),
      tripStartMs,
      tripEndMs,
      tripDurationMs,
      dayBands,
    }
  }

  const pointsPerDay = Math.max(
    params.pointsPerDay ?? DEFAULT_POINTS_PER_DAY,
    8,
  )
  const anchorTimes = buildAnchorTimes(
    tripStartMs,
    tripEndMs,
    projectedItems,
    dayBands,
    pointsPerDay,
  )
  const samplePoints = buildSamplePoints({
    anchorTimes,
    projectedItems,
    tripStartMs,
    tripDurationMs,
    width,
    height,
    pointsPerDay,
  })
  const baseline = Math.max(height - 10, 12)
  const ticks = buildTicks(projectedItems, samplePoints, baseline)
  const overlapZones = buildOverlapZones({
    overlapIntervals: buildOverlapIntervals(sortedDays, params.itemsByDayId),
    points: samplePoints,
    baseline,
    xForMs,
  })
  const { strokePath, areaPath } = buildPaths(samplePoints, baseline, width)
  const yForMs = (ms: number) =>
    interpolateY(samplePoints, xForMs(ms), baseline)
  const msForX = (x: number) =>
    round(
      tripStartMs + (clamp(x, 0, width) / Math.max(width, 1)) * tripDurationMs,
    )

  const findNearestItemAtMs = (
    ms: number,
    maxDistanceMs = Number.POSITIVE_INFINITY,
  ): WaveformTick | null => {
    let closest: WaveformTick | null = null
    let closestDistance = maxDistanceMs

    for (const tick of ticks) {
      const distance = Math.abs(tick.startMs - ms)
      if (distance <= closestDistance) {
        closestDistance = distance
        closest = tick
      }
    }

    return closest
  }

  const findNearestItemAtX = (
    x: number,
    hitSlopPx = DEFAULT_HIT_SLOP,
  ): WaveformTick | null => {
    let closest: WaveformTick | null = null
    let closestDistance = hitSlopPx

    for (const tick of ticks) {
      const distance = Math.abs(tick.x - x)
      if (distance <= closestDistance) {
        closestDistance = distance
        closest = tick
      }
    }

    return closest
  }

  return {
    width,
    height,
    baseline,
    tripStartMs,
    tripEndMs,
    tripDurationMs,
    hasWaveform: true,
    areaPath,
    strokePath,
    samplePoints,
    timedItems: ticks,
    ticks,
    dayBands,
    overlapZones,
    xForMs,
    yForMs,
    msForX,
    findNearestItemAtMs,
    findNearestItemAtX,
  }
}

export function useWaveformPath(params: {
  readonly days: MaybeRefOrGetter<readonly PersistedDay[]>
  readonly itemsByDayId: MaybeRefOrGetter<
    ReadonlyMap<string, readonly PersistedItem[]>
  >
  readonly width: MaybeRefOrGetter<number>
  readonly height: MaybeRefOrGetter<number>
  readonly pointsPerDay?: MaybeRefOrGetter<number | undefined>
}): ComputedRef<WaveformModel> {
  return computed(() =>
    buildWaveformModel({
      days: toValue(params.days),
      itemsByDayId: toValue(params.itemsByDayId),
      width: toValue(params.width),
      height: toValue(params.height),
      pointsPerDay:
        params.pointsPerDay == null ? undefined : toValue(params.pointsPerDay),
    }),
  )
}
