import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope } from 'vue'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useHeatmapLayer } from '@/domains/map/composables/use-heatmap-layer'
import { useMarkerLayer } from '@/domains/map/composables/use-marker-layer'
import { usePoiLayer } from '@/domains/map/composables/use-poi-layer'
import { useRouteLayer } from '@/domains/map/composables/use-route-layer'
import { useStreetlevelLayer } from '@/domains/map/composables/use-streetlevel-layer'
import { drawable, watchMemory } from '@/domains/map/utils/drawing-memory'

describe('drawable', () => {
  it('gives a map with a style', () => {
    const map = { style: {} }
    expect(drawable(map)).toBe(map)
  })

  it.each([
    ['no map', null],
    ['a map without its drawing memory', { style: null }],
    ['a map that is gone', { _removed: true }],
  ])('gives nothing for %s', (_name, map) => {
    expect(drawable(map)).toBeNull()
  })
})

describe('watchMemory', () => {
  let visibility: DocumentVisibilityState
  const show = (next: DocumentVisibilityState) => {
    visibility = next
    document.dispatchEvent(new Event('visibilitychange'))
  }

  function start() {
    const drawAgain = vi.fn()
    const giveUp = vi.fn()
    const watchMap = watchMemory(drawAgain, giveUp)
    /** Each new map has its own listeners. */
    const newMap = () => {
      const listeners = new Map<string, () => void>()
      watchMap({
        on: (name: string, listener: () => void) =>
          listeners.set(name, listener),
      } as unknown as MapLibreMap)
      return (name: string) => listeners.get(name)?.()
    }
    return { say: newMap(), newMap, drawAgain, giveUp }
  }

  beforeEach(() => {
    vi.useFakeTimers()
    visibility = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(
      () => visibility,
    )
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('asks for a new map once, when the phone keeps the memory', () => {
    const { say, drawAgain } = start()
    say('webglcontextlost')
    expect(drawAgain).not.toHaveBeenCalled()
    vi.advanceTimersByTime(10_000)
    show('visible')
    vi.advanceTimersByTime(10_000)
    expect(drawAgain).toHaveBeenCalledTimes(1)
  })

  it('asks at once when the phone gives the memory back', () => {
    const { say, drawAgain } = start()
    say('webglcontextlost')
    say('webglcontextrestored')
    vi.advanceTimersByTime(1)
    expect(drawAgain).toHaveBeenCalledTimes(1)
  })

  it('does nothing after the map is gone', () => {
    const { say, drawAgain } = start()
    say('webglcontextlost')
    say('remove')
    show('visible')
    vi.advanceTimersByTime(10_000)
    expect(drawAgain).not.toHaveBeenCalled()
  })

  it('gives up when the phone takes the next map at once', () => {
    const { say, newMap, drawAgain, giveUp } = start()
    say('webglcontextlost')
    vi.advanceTimersByTime(2000)
    newMap()('webglcontextlost')
    vi.advanceTimersByTime(2000)
    expect(drawAgain).toHaveBeenCalledTimes(1)
    expect(giveUp).toHaveBeenCalledTimes(1)
  })

  it('draws again when the phone takes the next map much later', () => {
    const { say, newMap, drawAgain, giveUp } = start()
    say('webglcontextlost')
    vi.advanceTimersByTime(60_000)
    newMap()('webglcontextlost')
    vi.advanceTimersByTime(2000)
    expect(drawAgain).toHaveBeenCalledTimes(2)
    expect(giveUp).not.toHaveBeenCalled()
  })

  it('waits until a person looks at the page again', () => {
    const { say, drawAgain } = start()
    visibility = 'hidden'
    say('webglcontextlost')
    vi.advanceTimersByTime(60_000)
    expect(drawAgain).not.toHaveBeenCalled()
    show('visible')
    vi.advanceTimersByTime(10_000)
    expect(drawAgain).toHaveBeenCalledTimes(1)
  })
})

describe('Issue 398: a layer whose map lost its drawing memory', () => {
  const layers = {
    heatmap: useHeatmapLayer,
    marker: useMarkerLayer,
    poi: usePoiLayer,
    route: useRouteLayer,
    streetlevel: useStreetlevelLayer,
  } as unknown as Record<string, (options: object) => unknown>

  beforeEach(() => setActivePinia(createPinia()))

  it.each(Object.keys(layers))('lets the page end (%s)', (name) => {
    const map = {
      style: {} as object | null,
      getLayer: () => ask(),
      getSource: () => ask(),
      getCanvas: () => document.createElement('canvas'),
      getStyle: () => ({ layers: [] }),
      addSource: vi.fn(),
      addLayer: vi.fn(),
      removeLayer: vi.fn(),
      removeSource: vi.fn(),
      on: vi.fn(),
      off: vi.fn(),
    }
    // MapLibre reads the layers from its style.
    const ask = () => (map.style as object).constructor && undefined
    const scope = effectScope()
    scope.run(() =>
      layers[name]?.({
        map,
        enabled: false,
        items: [],
        days: [],
        pins: [],
        poiPins: [],
        routes: [],
        itemsByDayId: {},
      }),
    )
    map.style = null
    expect(() => scope.stop()).not.toThrow()
  })
})
