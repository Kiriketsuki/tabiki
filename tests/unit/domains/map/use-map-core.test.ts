import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { Map as MapLibreMap } from 'maplibre-gl'
import {
  useMapCoreStore,
  type MapViewportState,
} from '@/domains/map/stores/use-map-core'
import { PERSON_MOVE } from '@/domains/map/utils/person-move'

const storage = new Map<string, string>()
const mockLocalStorage = {
  getItem: vi.fn((key: string) => storage.get(key) ?? null),
  setItem: vi.fn((key: string, value: string) => storage.set(key, value)),
}

Object.defineProperty(window, 'localStorage', {
  value: mockLocalStorage,
})

const STOPS: [number, number][] = [
  [-9.14, 38.72],
  [-8.63, 41.16],
]

const FLIGHT_MS = 700

/** Like MapLibre: each camera call stops the flight before it and fires moveend. */
function fakeMap(height: number) {
  const state = {
    easing: false,
    dragging: false,
    height,
    canvasHeight: height,
    padding: 0,
    bearing: 0,
    center: { lng: -8.9, lat: 39.9 },
  }
  const store = useMapCoreStore()
  const stop = () => {
    if (!state.easing) return
    state.easing = false
    store.handleMoveEnd({ type: 'moveend' })
  }
  const map = {
    state,
    stop,
    getContainer: () => ({ clientHeight: state.height }),
    getCanvas: () => ({ clientHeight: state.canvasHeight }),
    resize: vi.fn(() => {
      state.canvasHeight = state.height
      store.handleMoveEnd({ type: 'moveend' })
    }),
    getPadding: () => ({ bottom: state.padding }),
    getCenter: () => state.center,
    getZoom: () => 6,
    getBearing: () => state.bearing,
    getPitch: () => 0,
    isEasing: () => state.easing,
    isMoving: () => state.easing || state.dragging,
    setPadding: vi.fn(({ bottom }: { bottom: number }) => {
      stop()
      state.padding = bottom
      store.handleMoveEnd({ type: 'moveend' })
    }),
    fitBounds: vi.fn(
      (_bounds: unknown, options: { padding: number; duration: number }) => {
        stop()
        state.easing = options.duration > 0
        if (!state.easing) store.handleMoveEnd({ type: 'moveend' })
      },
    ),
  }
  store.setActiveTripKey('portugal')
  store.attachMap(map as unknown as MapLibreMap)
  return { map, store }
}

describe('useMapCoreStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    storage.clear()
    vi.clearAllMocks()
    document.documentElement.style.setProperty(
      '--motion-camera-travel',
      `${FLIGHT_MS}ms`,
    )
  })

  afterEach(() => {
    document.documentElement.style.removeProperty('--motion-camera-travel')
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('persists and restores map viewport state per trip', () => {
    const store = useMapCoreStore()
    const viewport: MapViewportState = {
      center: [139.7671, 35.6812],
      zoom: 10,
      bearing: 15,
      pitch: 35,
    }

    store.setActiveTripKey('japan-2026')
    store.saveViewport(viewport)

    expect(store.getSavedViewport()).toEqual(viewport)
    expect(mockLocalStorage.setItem).toHaveBeenCalledOnce()
  })

  it('returns null when stored viewport payload is invalid', () => {
    storage.set('trkip:map:viewport:japan-2026', '{"center":[1],"zoom":"bad"}')
    const store = useMapCoreStore()

    expect(store.getSavedViewport('japan-2026')).toBeNull()
  })

  it('tracks the active trip key and saved viewport presence', () => {
    const store = useMapCoreStore()
    store.setActiveTripKey('japan-2026')

    expect(store.activeTripKey).toBe('japan-2026')
    expect(store.hasSavedViewport()).toBe(false)

    store.saveViewport({
      center: [139.7, 35.6],
      zoom: 8,
      bearing: 0,
      pitch: 0,
    })

    expect(store.hasSavedViewport()).toBe(true)
  })

  it.each([
    ['a gesture', { originalEvent: {} }, true],
    ['a button of the app', PERSON_MOVE, true],
    ['a flight, a resize or a new sheet height', {}, false],
  ])('after %s, saves the position: %s', (_name, eventData, saves) => {
    const { store } = fakeMap(600)
    store.handleMoveEnd({ type: 'moveend', ...eventData })
    expect(store.hasSavedViewport()).toBe(saves)
  })

  it('saves north when MapLibre is about to turn the map to north', () => {
    const { map, store } = fakeMap(600)
    map.state.bearing = 5
    store.handleMoveEnd({ originalEvent: {} })
    expect(store.getSavedViewport()?.bearing).toBe(0)

    map.state.bearing = 40
    store.handleMoveEnd({ originalEvent: {} })
    expect(store.getSavedViewport()?.bearing).toBe(40)
  })

  it('reads a saved start position as no position', () => {
    const store = useMapCoreStore()
    const { center, zoom } = store.defaults
    store.saveViewport({ center, zoom, bearing: 0, pitch: 0 }, 'portugal')
    expect(store.hasSavedViewport('portugal')).toBe(false)

    store.saveViewport({ center, zoom: 11, bearing: 0, pitch: 0 }, 'singapore')
    expect(store.hasSavedViewport('singapore')).toBe(true)
  })

  it('starts the fit again when the sheet changes during the flight', () => {
    const { map, store } = fakeMap(600)
    store.fitToCoordinates(STOPS)
    store.setBottomInset(330)

    expect(map.setPadding).toHaveBeenCalledWith({ bottom: 330 })
    expect(map.fitBounds).toHaveBeenCalledTimes(2)
    expect(map.state.easing).toBe(true)
  })

  it('shows the first view of a trip without a flight', () => {
    const { map, store } = fakeMap(600)
    store.fitToCoordinates(STOPS, { atOnce: true })
    expect(map.fitBounds.mock.calls[0]?.[1].duration).toBe(0)

    store.fitToCoordinates(STOPS)
    expect(map.fitBounds.mock.calls[1]?.[1].duration).toBe(FLIGHT_MS)
  })

  it('fits the first view again only while the page opens', () => {
    vi.useFakeTimers()
    const { map, store } = fakeMap(600)
    store.fitToCoordinates(STOPS, { atOnce: true })
    store.setBottomInset(330)
    expect(map.fitBounds).toHaveBeenCalledTimes(2)
    expect(map.fitBounds.mock.calls[1]?.[1].duration).toBe(0)

    vi.advanceTimersByTime(FLIGHT_MS)
    store.setBottomInset(200)
    expect(map.fitBounds).toHaveBeenCalledTimes(2)
  })

  it.each([false, true])(
    'fits the stops to the space left by a late notice with reduced motion set to %s',
    (reduce) => {
      vi.useFakeTimers()
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: reduce && query === '(prefers-reduced-motion: reduce)',
      }))
      const { map, store } = fakeMap(520)
      store.setBottomInset(308)
      store.fitToCoordinates(STOPS, { atOnce: true })
      vi.advanceTimersByTime(120)
      // The page already has its new height when the map still has the old one.
      map.state.height = 479
      const spaces: number[] = []
      map.fitBounds.mockImplementationOnce(() => {
        spaces.push(map.state.canvasHeight - map.state.padding)
      })
      store.setBottomInset(285)
      expect(spaces).toEqual([194])
      expect(map.fitBounds.mock.calls[1]?.[1].duration).toBe(0)
      expect(store.hasSavedViewport()).toBe(false)
    },
  )

  it.each([false, true])(
    'keeps the first view through a slow map and a later notice with reduced motion set to %s',
    (reduce) => {
      vi.useFakeTimers()
      vi.stubGlobal('matchMedia', () => ({ matches: reduce }))
      const { map, store } = fakeMap(520)
      const instance = map as unknown as MapLibreMap
      store.detachMap()
      store.setBottomInset(308, instance)
      store.fitToCoordinates(STOPS, { atOnce: true }, instance)

      // The map fits the trip before the style loads.
      vi.advanceTimersByTime(5000)
      store.attachMap(instance)
      map.state.height = 479
      store.setBottomInset(285)
      expect(map.fitBounds).toHaveBeenCalledTimes(2)
      expect(map.fitBounds.mock.calls[1]?.[1].duration).toBe(0)

      // The notice can leave long after the camera comes to rest.
      vi.advanceTimersByTime(60000)
      map.state.height = 520
      store.setBottomInset(308)
      expect(map.fitBounds).toHaveBeenCalledTimes(3)
      expect(map.fitBounds.mock.calls[2]?.[1].duration).toBe(0)
      expect(store.hasSavedViewport()).toBe(false)
    },
  )

  it.each(['before', 'after'])(
    'fits the first sheet measurement %s the map loads and then a notice',
    (when) => {
      const { map, store } = fakeMap(520)
      const instance = map as unknown as MapLibreMap
      store.detachMap()
      store.setBottomInset(248, instance)
      store.fitToCoordinates(STOPS, { atOnce: true }, instance)
      if (when === 'after') store.attachMap(instance)
      store.setBottomInset(308, instance)
      if (when === 'before') store.attachMap(instance)
      expect(map.fitBounds).toHaveBeenCalledTimes(2)
      map.state.height = 479
      store.setBottomInset(285)
      expect(map.fitBounds).toHaveBeenCalledTimes(3)
      expect(map.fitBounds.mock.calls.map(([, fit]) => fit.duration)).toEqual([
        0, 0, 0,
      ])
      expect(store.hasSavedViewport()).toBe(false)
    },
  )

  it('fits the last measurement when the frame changes before the sheet', () => {
    const { map, store } = fakeMap(520)
    store.setBottomInset(308)
    store.fitToCoordinates(STOPS, { atOnce: true })
    map.state.height = 479
    store.setBottomInset(308)
    store.setBottomInset(285)
    expect(map.fitBounds).toHaveBeenCalledTimes(3)

    map.state.height = 520
    store.setBottomInset(308)
    expect(map.fitBounds).toHaveBeenCalledTimes(4)
    expect(store.hasSavedViewport()).toBe(false)
  })

  it.each([
    ['a drag', { originalEvent: {} }],
    ['a zoom button', PERSON_MOVE],
  ] as const)('keeps the chosen view when a notice follows %s', (_, event) => {
    const { map, store } = fakeMap(520)
    store.setBottomInset(308)
    store.fitToCoordinates(STOPS, { atOnce: true })
    store.handleMoveEnd(event)
    const chosen = store.getSavedViewport()
    expect(chosen).not.toBeNull()
    map.state.height = 479
    store.setBottomInset(285)
    expect(map.fitBounds).toHaveBeenCalledOnce()
    expect(store.getSavedViewport()).toEqual(chosen)
    expect(mockLocalStorage.setItem).toHaveBeenCalledOnce()
  })

  it('finishes a drag before it makes room for a notice', () => {
    const { map, store } = fakeMap(520)
    store.setBottomInset(308)
    store.fitToCoordinates(STOPS, { atOnce: true })
    map.state.dragging = true
    map.state.height = 479
    store.setBottomInset(300)
    store.setBottomInset(285)
    expect(map.state.canvasHeight).toBe(520)
    expect(map.state.padding).toBe(308)
    expect(store.hasSavedViewport()).toBe(false)

    map.state.center.lng = -10.8
    map.state.dragging = false
    store.handleMoveEnd({ originalEvent: {} })
    expect(store.getSavedViewport()?.center[0]).toBe(-10.8)
    expect(map.state.canvasHeight).toBe(479)
    expect(map.state.padding).toBe(285)
    expect(map.fitBounds).toHaveBeenCalledOnce()
  })

  it('does not move the map to the stops when the sheet changes later', () => {
    const { map, store } = fakeMap(600)
    store.fitToCoordinates(STOPS)
    map.stop()
    store.setBottomInset(330)

    expect(map.fitBounds).toHaveBeenCalledOnce()
    expect(store.hasSavedViewport()).toBe(false)
  })

  it('leaves room for the stops under a full sheet', () => {
    const { map, store } = fakeMap(600)
    store.setBottomInset(600)
    store.fitToCoordinates(STOPS)

    const { padding } = map.fitBounds.mock.calls[0][1]
    expect(map.state.padding + 2 * padding).toBeLessThan(600)
  })

  it.each([
    ['right of the trip banner', 7, 5, { left: 214, top: 56 }],
    ['below the trip banner', 5, 7, { left: 56, top: 124 }],
  ])('shows the stops %s when they are larger there', (...row) => {
    const [, zoomBeside, zoomBelow, expected] = row
    const { map, store } = fakeMap(600)
    const cameraForBounds = vi.fn(
      (_box: unknown, { padding }: { padding: { left: number } }) => ({
        zoom: padding.left > 56 ? zoomBeside : zoomBelow,
      }),
    )
    Object.assign(map, { cameraForBounds })
    store.fitToCoordinates(STOPS, {
      coveredCorner: { rightPx: 194, bottomPx: 104 },
    })

    const { padding } = map.fitBounds.mock.calls[0][1]
    expect(padding).toMatchObject(expected)
  })
})
