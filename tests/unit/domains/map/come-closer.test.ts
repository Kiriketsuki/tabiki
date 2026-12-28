import type { Map as MapLibreMap } from 'maplibre-gl'
import { expect, it, vi } from 'vitest'
import { CITY_ZOOM, comeCloser, isNear } from '@/domains/map/utils/come-closer'

const BANGKOK = { lng: 100.5, lat: 13.75 }

function mapAt(start: number, largest = 22) {
  let zoom = start
  const easeTo = vi.fn((to: { zoom: number }) => void (zoom = to.zoom))
  return {
    easeTo,
    getZoom: () => zoom,
    getMaxZoom: () => largest,
  } as unknown as MapLibreMap & { easeTo: typeof easeTo }
}

it('needs three taps from the first look to one city', () => {
  const map = mapAt(2.2)
  let taps = 0
  for (; !isNear(map, CITY_ZOOM); taps++) comeCloser(map, BANGKOK)
  expect(taps).toBe(3)
  expect(map.easeTo).toHaveBeenLastCalledWith(
    expect.objectContaining({ center: [100.5, 13.75] }),
    expect.objectContaining({ startedByPerson: true }),
  )
})

it('takes a pin at the end of a saved map that has no city', () => {
  const map = mapAt(5, 6)
  expect(isNear(map, CITY_ZOOM)).toBe(false)
  comeCloser(map, BANGKOK)
  expect(map.getZoom()).toBe(6)
  expect(isNear(map, CITY_ZOOM)).toBe(true)
})
