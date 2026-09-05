import type { FeatureCollection, Point } from 'geojson'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'

export type HeatmapMode = 'coverage' | 'discovery'

export interface HeatmapFeatureProperties {
  readonly cellId: string
  readonly mode: HeatmapMode
  readonly weight: number
  readonly poiWeight: number
  readonly coverageWeight: number
  readonly sampleCount: number
  readonly dayId: string | null
  readonly isActiveDay: boolean
}

export interface HeatmapSummary {
  readonly mode: HeatmapMode
  readonly activeDayId: string | null
  readonly pointCount: number
  readonly poiCount: number
  readonly coverageCount: number
  readonly cellCount: number
  readonly maxWeight: number
}

export interface HeatmapBuildResult {
  readonly dataset: FeatureCollection<Point, HeatmapFeatureProperties>
  readonly summary: HeatmapSummary
}

export interface HeatmapComputePayload {
  readonly mode: HeatmapMode
  readonly items: readonly PersistedItem[]
  readonly poiPins: readonly PersistedPin[]
  readonly days: readonly PersistedDay[]
  readonly activeDayId: string | null
  readonly cellSizeMeters?: number
  readonly kernelRadiusMeters?: number
}

export interface HeatmapComputeRequest {
  readonly type: 'compute'
  readonly requestId: number
  readonly payload: HeatmapComputePayload
}

export interface HeatmapComputeResponse {
  readonly type: 'result'
  readonly requestId: number
  readonly result: HeatmapBuildResult
}

export interface HeatmapComputeErrorResponse {
  readonly type: 'error'
  readonly requestId: number
  readonly error: string
}

export type HeatmapWorkerMessage =
  | HeatmapComputeRequest
  | HeatmapComputeResponse
  | HeatmapComputeErrorResponse

interface HeatmapContribution {
  readonly x: number
  readonly y: number
  readonly dayId: string | null
  readonly source: 'poi' | 'coverage'
  readonly weight: number
}

interface HeatmapCellAggregate {
  weight: number
  poiWeight: number
  coverageWeight: number
  sampleCount: number
  dayId: string | null
}

const EARTH_RADIUS_METERS = 6_378_137
const DEFAULT_CELL_SIZE_METERS = 1_000
const DEFAULT_KERNEL_RADIUS_METERS = 2_400

function isFiniteCoordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isHeatmapWorkerMessage(
  value: unknown,
): value is HeatmapComputeRequest {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  return candidate.type === 'compute' && typeof candidate.requestId === 'number'
}

function radians(value: number): number {
  return (value * Math.PI) / 180
}

function degrees(value: number): number {
  return (value * 180) / Math.PI
}

function project(lng: number, lat: number): readonly [number, number] {
  const x = EARTH_RADIUS_METERS * radians(lng)
  const y =
    EARTH_RADIUS_METERS * Math.log(Math.tan(Math.PI / 4 + radians(lat) / 2))
  return [x, y]
}

function unproject(x: number, y: number): readonly [number, number] {
  const lng = degrees(x / EARTH_RADIUS_METERS)
  const lat = degrees(
    2 * Math.atan(Math.exp(y / EARTH_RADIUS_METERS)) - Math.PI / 2,
  )
  return [lng, lat]
}

function getCellIndex(value: number, cellSizeMeters: number): number {
  return Math.floor(value / cellSizeMeters)
}

function getCellCenter(
  cellX: number,
  cellY: number,
  cellSizeMeters: number,
): readonly [number, number] {
  return [(cellX + 0.5) * cellSizeMeters, (cellY + 0.5) * cellSizeMeters]
}

function getKernelWeight(distanceMeters: number, radiusMeters: number): number {
  if (distanceMeters > radiusMeters) return 0
  const sigma = Math.max(radiusMeters / 2, 1)
  return Math.exp(-((distanceMeters * distanceMeters) / (2 * sigma * sigma)))
}

function hasItemCoordinates(item: PersistedItem): boolean {
  return (
    isFiniteCoordinate(item.location?.lat) &&
    isFiniteCoordinate(item.location?.lng)
  )
}

function hasPinCoordinates(pin: PersistedPin): boolean {
  return (
    isFiniteCoordinate(pin.location?.lat) &&
    isFiniteCoordinate(pin.location?.lng)
  )
}

function mapDays(
  days: readonly PersistedDay[],
): ReadonlyMap<string, PersistedDay> {
  return new Map(days.map((day) => [day.id, day]))
}

function buildCoverageContributions(params: {
  readonly items: readonly PersistedItem[]
  readonly dayMap: ReadonlyMap<string, PersistedDay>
  readonly activeDayId: string | null
}): HeatmapContribution[] {
  return params.items
    .filter(
      (
        item,
      ): item is PersistedItem & {
        readonly location: NonNullable<PersistedItem['location']> & {
          readonly lat: number
          readonly lng: number
        }
      } => hasItemCoordinates(item),
    )
    .filter(
      (item) =>
        params.activeDayId == null || item.day_id === params.activeDayId,
    )
    .map((item) => {
      const [x, y] = project(item.location.lng, item.location.lat)
      return {
        x,
        y,
        dayId: params.dayMap.get(item.day_id)?.id ?? item.day_id,
        source: 'coverage' as const,
        weight: 1,
      }
    })
}

function buildDiscoveryContributions(params: {
  readonly poiPins: readonly PersistedPin[]
  readonly items: readonly PersistedItem[]
  readonly activeDayId: string | null
}): HeatmapContribution[] {
  const coverageItems = params.items
    .filter(
      (
        item,
      ): item is PersistedItem & {
        readonly location: NonNullable<PersistedItem['location']> & {
          readonly lat: number
          readonly lng: number
        }
      } => hasItemCoordinates(item),
    )
    .filter((item) => {
      return params.activeDayId == null || item.day_id === params.activeDayId
    })

  const contributions: HeatmapContribution[] = []

  for (const pin of params.poiPins) {
    if (pin.source !== 'poi' || !hasPinCoordinates(pin)) continue
    const [x, y] = project(pin.location.lng, pin.location.lat)
    contributions.push({
      x,
      y,
      dayId: pin.day_id,
      source: 'poi',
      weight: 1,
    })
  }

  for (const item of coverageItems) {
    const [x, y] = project(item.location.lng, item.location.lat)
    contributions.push({
      x,
      y,
      dayId: item.day_id,
      source: 'coverage',
      weight: -1,
    })
  }

  return contributions
}

function buildContributions(
  params: HeatmapComputePayload,
): HeatmapContribution[] {
  const activeDayId = params.activeDayId ?? null
  if (params.mode === 'coverage') {
    return buildCoverageContributions({
      items: params.items,
      dayMap: mapDays(params.days),
      activeDayId,
    })
  }

  return buildDiscoveryContributions({
    poiPins: params.poiPins,
    items: params.items,
    activeDayId,
  })
}

function aggregateContributions(
  contributions: readonly HeatmapContribution[],
  params: HeatmapComputePayload,
): HeatmapBuildResult {
  const cellSizeMeters = Math.max(
    params.cellSizeMeters ?? DEFAULT_CELL_SIZE_METERS,
    100,
  )
  const kernelRadiusMeters = Math.max(
    params.kernelRadiusMeters ?? DEFAULT_KERNEL_RADIUS_METERS,
    cellSizeMeters,
  )
  const radiusCells = Math.max(
    1,
    Math.ceil(kernelRadiusMeters / cellSizeMeters),
  )
  const cells = new Map<string, HeatmapCellAggregate>()

  for (const contribution of contributions) {
    const cellX = getCellIndex(contribution.x, cellSizeMeters)
    const cellY = getCellIndex(contribution.y, cellSizeMeters)

    for (let offsetX = -radiusCells; offsetX <= radiusCells; offsetX += 1) {
      for (let offsetY = -radiusCells; offsetY <= radiusCells; offsetY += 1) {
        const candidateX = cellX + offsetX
        const candidateY = cellY + offsetY
        const [centerX, centerY] = getCellCenter(
          candidateX,
          candidateY,
          cellSizeMeters,
        )
        const distanceMeters = Math.hypot(
          contribution.x - centerX,
          contribution.y - centerY,
        )
        const kernel = getKernelWeight(distanceMeters, kernelRadiusMeters)
        if (kernel <= 0) continue

        const key = `${candidateX}:${candidateY}`
        const existing = cells.get(key) ?? {
          weight: 0,
          poiWeight: 0,
          coverageWeight: 0,
          sampleCount: 0,
          dayId: contribution.dayId,
        }

        const weightedValue = contribution.weight * kernel
        existing.weight += weightedValue
        if (contribution.source === 'poi') {
          existing.poiWeight += kernel
        } else {
          existing.coverageWeight += kernel
        }
        existing.sampleCount += 1
        existing.dayId = existing.dayId ?? contribution.dayId
        cells.set(key, existing)
      }
    }
  }

  const positiveCells = [...cells.entries()]
    .map(([cellId, aggregate]) => {
      const [cellX, cellY] = cellId
        .split(':')
        .map((part) => Number.parseInt(part, 10))
      const [centerX, centerY] = getCellCenter(cellX, cellY, cellSizeMeters)
      const [lng, lat] = unproject(centerX, centerY)
      const netWeight = Math.max(0, aggregate.weight)
      return {
        cellId,
        lng,
        lat,
        netWeight,
        aggregate,
      }
    })
    .filter((candidate) => candidate.netWeight > 0)

  const maxWeight = positiveCells.reduce(
    (highest, cell) => Math.max(highest, cell.netWeight),
    0,
  )

  const features = positiveCells.map((cell) => ({
    type: 'Feature' as const,
    id: cell.cellId,
    geometry: {
      type: 'Point' as const,
      coordinates: [cell.lng, cell.lat] as [number, number],
    },
    properties: {
      cellId: cell.cellId,
      mode: params.mode,
      weight: maxWeight > 0 ? cell.netWeight / maxWeight : 0,
      poiWeight: cell.aggregate.poiWeight,
      coverageWeight: cell.aggregate.coverageWeight,
      sampleCount: cell.aggregate.sampleCount,
      dayId: cell.aggregate.dayId,
      isActiveDay:
        params.activeDayId == null ||
        cell.aggregate.dayId === params.activeDayId,
    },
  }))

  return {
    dataset: {
      type: 'FeatureCollection',
      features,
    },
    summary: {
      mode: params.mode,
      activeDayId: params.activeDayId ?? null,
      pointCount: features.length,
      poiCount: contributions.filter(
        (contribution) => contribution.source === 'poi',
      ).length,
      coverageCount: contributions.filter(
        (contribution) => contribution.source === 'coverage',
      ).length,
      cellCount: cells.size,
      maxWeight,
    },
  }
}

export function buildHeatmapCollection(
  params: HeatmapComputePayload,
): HeatmapBuildResult {
  const contributions = buildContributions(params)
  return aggregateContributions(contributions, params)
}

function handleWorkerMessage(
  event: MessageEvent<unknown>,
  postMessage: (message: HeatmapWorkerMessage) => void,
): void {
  if (!isHeatmapWorkerMessage(event.data)) return

  try {
    const result = buildHeatmapCollection(event.data.payload)
    const response: HeatmapComputeResponse = {
      type: 'result',
      requestId: event.data.requestId,
      result,
    }
    postMessage(response)
  } catch (reason) {
    const response: HeatmapComputeErrorResponse = {
      type: 'error',
      requestId: event.data.requestId,
      error:
        reason instanceof Error ? reason.message : 'Heatmap compute failed',
    }
    postMessage(response)
  }
}

const isDedicatedWorkerContext =
  typeof document === 'undefined' &&
  typeof self !== 'undefined' &&
  typeof (self as { postMessage?: unknown }).postMessage === 'function'

if (isDedicatedWorkerContext) {
  const workerGlobal = self as {
    addEventListener(
      type: 'message',
      listener: (event: MessageEvent<unknown>) => void,
    ): void
    postMessage(message: HeatmapWorkerMessage): void
  }
  workerGlobal.addEventListener('message', (event: MessageEvent<unknown>) => {
    handleWorkerMessage(event, (message) => workerGlobal.postMessage(message))
  })
}
