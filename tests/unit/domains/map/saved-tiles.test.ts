import { describe, expect, it } from 'vitest'
import { hasStreetsAt } from '@/domains/map/saved-tiles'

const LISBON = { lat: 38.7139, lng: -9.1335 }
const map = { maxZoom: 14 as const, tiles: ['5/15/12', '14/7776/6278'] }

describe('the streets of a saved map at a place', () => {
  it.each([5, 5.9, 14, 18])('are there at zoom %f', (zoom) => {
    expect(hasStreetsAt(map, LISBON, zoom)).toBe(true)
  })

  it('are missing at a zoom between, and at another place', () => {
    expect(hasStreetsAt(map, LISBON, 9)).toBe(false)
    expect(hasStreetsAt(map, { lat: 37.0156, lng: -7.9352 }, 14)).toBe(false)
  })
})
