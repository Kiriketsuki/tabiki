import { cameraDuration } from '@/shared/motion'
import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { isPersonMove } from '@/domains/map/utils/person-move'

export interface MapViewportState {
  readonly center: [number, number]
  readonly zoom: number
  readonly bearing: number
  readonly pitch: number
}

export interface FitMapOptions {
  readonly maxZoom?: number
  readonly padding?: number
}

export interface MapInsets {
  readonly top: number
  readonly bottom: number
}

const VIEWPORT_STORAGE_PREFIX = 'trkip:map:viewport:'
const DEFAULT_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'
const DEFAULT_CENTER: [number, number] = [103.8198, 1.3521]
const DEFAULT_ZOOM = 2.2
const START_TOLERANCE = 0.01
const EDGE_PADDING_PX = 56
// A full sheet hides the whole map, and MapLibre cannot fit stops into no space.
const MAX_INSET_SHARE = 0.75
const MIN_VISIBLE_SHARE = 0.1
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
  return (
    Math.abs(center[0] - DEFAULT_CENTER[0]) < START_TOLERANCE &&
    Math.abs(center[1] - DEFAULT_CENTER[1]) < START_TOLERANCE &&
    Math.abs(zoom - DEFAULT_ZOOM) < START_TOLERANCE
  )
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
  let runningFit: {
    readonly coordinates: readonly [number, number][]
    readonly options: FitMapOptions
  } | null = null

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
    if (!isPersonMove(event)) return

    const viewport = captureViewport()
    if (!viewport) return
    const snapsToNorth = Math.abs(viewport.bearing) < BEARING_SNAP_DEG
    saveViewport(snapsToNorth ? { ...viewport, bearing: 0 } : viewport)
  }

  /**
   * Keeps the visual centre of the map between the trip banner and the trip
   * sheet. MapLibre stops a flight when the padding changes, so a fit that runs
   * starts again.
   */
  function setInsets(insets: MapInsets): void {
    const instance = map.value
    if (!instance) return

    const heightPx = instance.getContainer().clientHeight
    const bottom = Math.min(insets.bottom, heightPx * MAX_INSET_SHARE)
    const top = Math.min(
      insets.top,
      heightPx * (1 - MIN_VISIBLE_SHARE) - bottom,
    )
    const current = instance.getPadding()
    if (current.bottom === bottom && current.top === top) return

    const stoppedFit = runningFit
    instance.setPadding({ top, bottom })
    if (stoppedFit) {
      fitToCoordinates(stoppedFit.coordinates, stoppedFit.options)
    }
  }

  function restoreViewport(tripKey = activeTripKey.value): boolean {
    const instance = map.value
    const saved = getSavedViewport(tripKey)
    if (!instance || !saved) return false

    instance.jumpTo(saved)
    return true
  }

  function fitToCoordinates(
    coordinates: readonly [number, number][],
    options: FitMapOptions = {},
  ): boolean {
    const instance = map.value
    if (!instance || coordinates.length === 0) return false

    const validCoordinates = coordinates.filter(
      ([lng, lat]) => isFiniteCoordinate(lng) && isFiniteCoordinate(lat),
    )
    if (validCoordinates.length === 0) return false

    // A small map keeps at least half of its visible height for the stops.
    const { top = 0, bottom = 0 } = instance.getPadding()
    const visibleHeightPx = instance.getContainer().clientHeight - top - bottom
    const padding =
      options.padding ?? Math.min(EDGE_PADDING_PX, visibleHeightPx / 4)
    const maxZoom = options.maxZoom ?? 12

    if (validCoordinates.length === 1) {
      instance.easeTo({
        center: validCoordinates[0],
        zoom: maxZoom,
        duration: cameraDuration('travel'),
      })
      runningFit = instance.isEasing() ? { coordinates, options } : null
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

    instance.fitBounds(
      [
        [bounds.minLng, bounds.minLat],
        [bounds.maxLng, bounds.maxLat],
      ],
      {
        padding,
        maxZoom,
        duration: cameraDuration('travel'),
      },
    )
    // The flight stops the one before it, which fires moveend before this line.
    runningFit = instance.isEasing() ? { coordinates, options } : null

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
    captureViewport,
    handleMoveEnd,
    setInsets,
    restoreViewport,
    fitToCoordinates,
    startConnectivity,
    stopConnectivity,
    defaults: {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
    },
  }
})
