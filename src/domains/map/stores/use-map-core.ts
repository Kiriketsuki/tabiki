import { cameraDuration } from '@/shared/motion'
import { recordFault } from '@/shared/report-log'
import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import type { Map as MapLibreMap, PaddingOptions } from 'maplibre-gl'
import { isPersonMove } from '@/domains/map/utils/person-move'

export interface MapViewportState {
  readonly center: [number, number]
  readonly zoom: number
  readonly bearing: number
  readonly pitch: number
}

export interface FitMapOptions {
  /** The part of the map that the trip banner covers, from the top left. */
  readonly coveredCorner?: MapCorner | null
  readonly maxZoom?: number
  readonly padding?: number
  /** The first view of a trip shows its stops with no flight. */
  readonly atOnce?: boolean
}

export interface MapCorner {
  readonly rightPx: number
  readonly bottomPx: number
}

const VIEWPORT_STORAGE_PREFIX = 'trkip:map:viewport:'
const DEFAULT_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'
/** Without a goal, a new trip shows the world. */
const DEFAULT_CENTER: [number, number] = [15, 22]
const DEFAULT_ZOOM = 0.3
/** Before version 0.9, each new trip started here. */
const OLD_CENTER: [number, number] = [103.8198, 1.3521]
const OLD_ZOOM = 2.2
const START_TOLERANCE = 0.01
const EDGE_PADDING_PX = 56
// A late notice can change the first view even when the camera has no flight.
const FIRST_LAYOUT_MS = 480
/** A pin stands on its point, so it needs its whole height above the point. */
const PIN_HEIGHT_PX = 20
// A full sheet hides the whole map, and MapLibre cannot fit stops into no space.
const MAX_INSET_SHARE = 0.75
// MapLibre turns the map to north by itself below this angle. It does so after
// the gesture ends, so the end of the gesture still holds the old angle.
const BEARING_SNAP_DEG = 7

function isFiniteCoordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isViewportState(value: unknown): value is MapViewportState {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  const center = candidate['center']

  return (
    Array.isArray(center) &&
    center.length === 2 &&
    isFiniteCoordinate(center[0]) &&
    isFiniteCoordinate(center[1]) &&
    isFiniteCoordinate(candidate['zoom']) &&
    isFiniteCoordinate(candidate['bearing']) &&
    isFiniteCoordinate(candidate['pitch'])
  )
}

/**
 * Older versions saved the start position before the first flight, so phones hold
 * it for trips that nobody moved.
 */
function isStartPosition({ center, zoom }: MapViewportState): boolean {
  const starts = [
    [...DEFAULT_CENTER, DEFAULT_ZOOM],
    [...OLD_CENTER, OLD_ZOOM],
  ]
  return starts.some((start) =>
    [...center, zoom].every(
      (value, index) => Math.abs(value - start[index]) < START_TOLERANCE,
    ),
  )
}

/**
 * The trip banner covers one corner. The stops fit below it or to the right of
 * it, and the area that shows them larger wins.
 */
function paddingBesideCorner(
  map: MapLibreMap,
  box: [[number, number], [number, number]],
  corner: MapCorner,
  edgePx: number,
  visibleHeightPx: number,
): PaddingOptions {
  const edges = { top: edgePx, right: edgePx, bottom: edgePx, left: edgePx }
  const top = corner.bottomPx + PIN_HEIGHT_PX
  const below = {
    ...edges,
    top,
    bottom: Math.min(edgePx, Math.max(0, visibleHeightPx - top) / 4),
  }
  const beside = { ...edges, left: corner.rightPx + PIN_HEIGHT_PX }
  const zoomIn = (padding: PaddingOptions) =>
    map.cameraForBounds(box, { padding })?.zoom ?? Number.NEGATIVE_INFINITY

  return zoomIn(beside) > zoomIn(below) ? beside : below
}

function toStorageKey(tripKey: string): string {
  return `${VIEWPORT_STORAGE_PREFIX}${tripKey}`
}

function readViewport(tripKey: string): MapViewportState | null {
  try {
    const raw = localStorage.getItem(toStorageKey(tripKey))
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!isViewportState(parsed) || isStartPosition(parsed)) return null
    return parsed
  } catch {
    return null
  }
}

function writeViewport(tripKey: string, viewport: MapViewportState): void {
  try {
    localStorage.setItem(toStorageKey(tripKey), JSON.stringify(viewport))
  } catch {
    // Keep the map usable even when storage is unavailable.
  }
}

interface Fit {
  readonly coordinates: readonly [number, number][]
  readonly options: FitMapOptions
}

export const useMapCoreStore = defineStore('map-core', () => {
  const map = shallowRef<MapLibreMap | null>(null)
  const booting = ref(false)
  const ready = ref(false)
  const error = ref<string | null>(null)
  const isOnline = ref(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const activeTripKey = ref<string | null>(null)

  let connectivityUsers = 0
  let runningFit: Fit | null = null
  let waitingInsetPx: number | null = null

  function handleOnline(): void {
    isOnline.value = true
  }

  function handleOffline(): void {
    isOnline.value = false
  }

  function startConnectivity(): void {
    if (typeof window === 'undefined') return
    if (connectivityUsers === 0) {
      window.addEventListener('online', handleOnline)
      window.addEventListener('offline', handleOffline)
    }
    connectivityUsers += 1
  }

  function stopConnectivity(): void {
    if (typeof window === 'undefined' || connectivityUsers === 0) return
    connectivityUsers -= 1
    if (connectivityUsers === 0) {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }

  function setActiveTripKey(tripKey: string | null): void {
    activeTripKey.value = tripKey
  }

  function setBooting(value: boolean): void {
    booting.value = value
  }

  function setError(message: string | null): void {
    // One failed map can give one error per tile.
    if (message && !error.value) recordFault('fault:map')
    error.value = message
  }

  function attachMap(nextMap: MapLibreMap): void {
    map.value = nextMap
    ready.value = true
    error.value = null
  }

  function detachMap(): void {
    map.value = null
    runningFit = null
    waitingInsetPx = null
    ready.value = false
    booting.value = false
  }

  function getSavedViewport(
    tripKey = activeTripKey.value,
  ): MapViewportState | null {
    if (!tripKey) return null
    return readViewport(tripKey)
  }

  function hasSavedViewport(tripKey = activeTripKey.value): boolean {
    return getSavedViewport(tripKey) !== null
  }

  function forgetViewport(tripKey: string) {
    if (activeTripKey.value === tripKey) activeTripKey.value = null
    localStorage.removeItem(toStorageKey(tripKey))
  }

  function saveViewport(
    viewport: MapViewportState,
    tripKey = activeTripKey.value,
  ): void {
    if (!tripKey) return
    writeViewport(tripKey, viewport)
  }

  function captureViewport(): MapViewportState | null {
    const instance = map.value
    if (!instance) return null

    const center = instance.getCenter()
    return {
      center: [center.lng, center.lat],
      zoom: instance.getZoom(),
      bearing: instance.getBearing(),
      pitch: instance.getPitch(),
    }
  }

  function handleMoveEnd(event: object): void {
    runningFit = null
    const viewport = isPersonMove(event) ? captureViewport() : null
    if (viewport) {
      const snapsToNorth = Math.abs(viewport.bearing) < BEARING_SNAP_DEG
      saveViewport(snapsToNorth ? { ...viewport, bearing: 0 } : viewport)
    }
    // A resize sends its own moveend. Take the last size only once.
    if (waitingInsetPx !== null) {
      const inset = waitingInsetPx
      waitingInsetPx = null
      setBottomInset(inset)
    }
  }

  /**
   * Keeps the visual centre of the map above the trip sheet. MapLibre stops a
   * flight when the padding changes, so a fit that runs starts again.
   */
  function setBottomInset(
    insetPx: number,
    instance: MapLibreMap | null = map.value,
  ): void {
    if (!instance) return

    // A change of padding can end a drag before the map reports its position.
    // Only a flight to the stops can start again. The first view has no flight.
    if (instance.isMoving() && (!runningFit || runningFit.options.atOnce)) {
      waitingInsetPx = insetPx
      return
    }

    const box = instance.getContainer()
    const canvas = instance.getCanvas()
    const resize =
      canvas.clientHeight !== box.clientHeight ||
      canvas.clientWidth !== box.clientWidth
    const maxInsetPx = box.clientHeight * MAX_INSET_SHARE
    const bottom = Math.min(insetPx, maxInsetPx)
    const changePadding = instance.getPadding().bottom !== bottom
    if (!resize && !changePadding) return

    // A notice can shorten the page before the map has measured its new height.
    const stoppedFit = runningFit
    if (resize) instance.resize()
    if (changePadding) instance.setPadding({ bottom })
    if (stoppedFit) {
      fitToCoordinates(stoppedFit.coordinates, stoppedFit.options, instance)
    }
  }

  /**
   * The trip sheet can still change its height while the page opens.
   * Keep the first fit long enough to measure again. Both fits stay instant.
   */
  function rememberFit(instance: MapLibreMap, fit: Fit): void {
    if (!fit.options.atOnce) {
      runningFit = instance.isEasing() ? fit : null
      return
    }
    runningFit = fit
    setTimeout(
      () => {
        if (runningFit === fit) runningFit = null
      },
      Math.max(FIRST_LAYOUT_MS, cameraDuration('travel')),
    )
  }

  function fitToCoordinates(
    coordinates: readonly [number, number][],
    options: FitMapOptions = {},
    instance: MapLibreMap | null = map.value,
  ): boolean {
    if (!instance || coordinates.length === 0) return false

    const validCoordinates = coordinates.filter(
      ([lng, lat]) => isFiniteCoordinate(lng) && isFiniteCoordinate(lat),
    )
    if (validCoordinates.length === 0) return false

    // A small map keeps at least half of its visible height for the stops.
    const visibleHeightPx =
      instance.getContainer().clientHeight - (instance.getPadding().bottom ?? 0)
    const padding =
      options.padding ?? Math.min(EDGE_PADDING_PX, visibleHeightPx / 4)
    const maxZoom = options.maxZoom ?? 12

    const corner = options.coveredCorner
    const duration = options.atOnce ? 0 : cameraDuration('travel')

    if (validCoordinates.length === 1) {
      const offset: [number, number] = [
        0,
        corner ? (corner.bottomPx + PIN_HEIGHT_PX) / 2 : 0,
      ]
      instance.easeTo({
        center: validCoordinates[0],
        zoom: maxZoom,
        offset,
        duration,
      })
      rememberFit(instance, { coordinates, options })
      return true
    }

    const bounds = validCoordinates.reduce(
      (accumulator, [lng, lat]) => {
        accumulator.minLng = Math.min(accumulator.minLng, lng)
        accumulator.maxLng = Math.max(accumulator.maxLng, lng)
        accumulator.minLat = Math.min(accumulator.minLat, lat)
        accumulator.maxLat = Math.max(accumulator.maxLat, lat)
        return accumulator
      },
      {
        minLng: Number.POSITIVE_INFINITY,
        maxLng: Number.NEGATIVE_INFINITY,
        minLat: Number.POSITIVE_INFINITY,
        maxLat: Number.NEGATIVE_INFINITY,
      },
    )

    const box: [[number, number], [number, number]] = [
      [bounds.minLng, bounds.minLat],
      [bounds.maxLng, bounds.maxLat],
    ]
    instance.fitBounds(box, {
      padding: corner
        ? paddingBesideCorner(instance, box, corner, padding, visibleHeightPx)
        : padding,
      maxZoom,
      duration,
    })
    // The flight stops the one before it, which fires moveend before this line.
    rememberFit(instance, { coordinates, options })

    return true
  }

  const styleUrl = computed(
    () => import.meta.env.VITE_PMTILES_URL?.trim() || DEFAULT_STYLE_URL,
  )

  return {
    map,
    booting,
    ready,
    error,
    isOnline,
    activeTripKey,
    styleUrl,
    setActiveTripKey,
    setBooting,
    setError,
    attachMap,
    detachMap,
    getSavedViewport,
    hasSavedViewport,
    saveViewport,
    forgetViewport,
    captureViewport,
    handleMoveEnd,
    setBottomInset,
    fitToCoordinates,
    startConnectivity,
    stopConnectivity,
    defaults: {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
    },
  }
})
