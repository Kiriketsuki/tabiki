import { describe, it, expect } from 'vitest'
import { createSteppedZoom } from '@/domains/map/composables/use-stepped-zoom'

/** A map whose camera stays part way until the test finishes the ease. */
function fakeMap(zoom: number) {
  const listeners: (() => void)[] = []
  const map = {
    zoom,
    easing: false,
    targets: [] as number[],
    getZoom: () => map.zoom,
    getMinZoom: () => 0,
    getMaxZoom: () => 8,
    isEasing: () => map.easing,
    on: (_type: 'moveend', fn: () => void) => void listeners.push(fn),
    off: () => {},
    stop: () => {
      if (!map.easing) return
      map.easing = false
      listeners.forEach((fn) => fn())
    },
    easeTo: (options: { zoom: number; duration: number }) => {
      map.stop()
      map.targets.push(options.zoom)
      map.easing = options.duration > 0
      if (!map.easing) map.zoom = options.zoom
    },
  }
  return map
}

describe('createSteppedZoom', () => {
  it('starts a second step from the last target', () => {
    const map = fakeMap(5)
    const step = createSteppedZoom()
    step(map, 1, 240)
    map.zoom = 5.41
    step(map, 1, 240)

    expect(map.targets).toEqual([6, 7])
  })

  it('starts from the real zoom after another camera move', () => {
    const map = fakeMap(5)
    const step = createSteppedZoom()
    step(map, 1, 240)
    map.stop()
    map.zoom = 3
    map.easing = true
    step(map, -1, 240)

    expect(map.targets).toEqual([6, 2])
  })

  it('keeps the target inside the zoom limits', () => {
    const map = fakeMap(7.5)
    const step = createSteppedZoom()
    step(map, 1, 240)
    step(map, 1, 240)
    step(map, -1, 240)

    expect(map.targets).toEqual([8, 8, 7])
  })

  it('holds no target when the step has no animation', () => {
    const map = fakeMap(5)
    const step = createSteppedZoom()
    step(map, 1, 0)
    map.zoom = 2
    map.easing = true
    step(map, 1, 240)

    expect(map.targets).toEqual([6, 3])
  })
})
