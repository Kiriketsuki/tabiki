import { describe, expect, it } from 'vitest'
import { mapScale } from '@/domains/map/utils/map-scale'
import { stripCamera } from '@/domains/map/utils/strip-camera'

const STRIP = { width: 200, height: 560 }

describe('the camera of a day strip', () => {
  it('keeps north at the top for a way from north to south', () => {
    const camera = stripCamera(
      [
        [-9.14, 38.77],
        [-9.14, 38.7],
      ],
      STRIP,
    )
    expect(camera?.bearing).toBe(0)
    expect(camera?.center[0]).toBeCloseTo(-9.14, 5)
    expect(camera?.center[1]).toBeCloseTo(38.735, 3)
  })

  it('turns with a way from west to east and shows it larger', () => {
    const places = [
      [-9.3, 38.7],
      [-9.1, 38.7],
    ] as const
    const camera = stripCamera(places, STRIP)
    expect(Math.abs(camera!.bearing)).toBeGreaterThanOrEqual(60)
    // Without a turn, the way must fit the narrow side of the strip.
    const lengthPx = (0.2 / 360) * 512 * 2 ** camera!.zoom
    expect(lengthPx).toBeGreaterThan(2 * STRIP.width)
  })

  it('shows one place close, and nothing without a place or a size', () => {
    expect(stripCamera([[-9.1, 38.7]], STRIP)).toMatchObject({ zoom: 15 })
    expect(stripCamera([], STRIP)).toBeNull()
    expect(stripCamera([[-9.1, 38.7]], { width: 0, height: 0 })).toBeNull()
  })
})

describe('the scale of the map', () => {
  it.each([
    [12, 38.7, '500 m'],
    [15, 38.7, '100 m'],
    [5, 0, '100 km'],
  ])('writes a round distance at zoom %s', (zoom, lat, label) => {
    const scale = mapScale(zoom, lat)
    expect(scale?.label).toBe(label)
    expect(scale?.widthPx).toBeLessThanOrEqual(56)
  })
})
