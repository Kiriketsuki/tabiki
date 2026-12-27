import { describe, expect, it } from 'vitest'
import { isPoint, pointOf } from '@/shared/point'

describe('A place on the map', () => {
  it.each([
    ['a city', { lat: 38.7, lng: -9.1 }],
    ['a place on the equator', { lat: 0, lng: 32.5 }],
    ['a place on the meridian of Greenwich', { lat: 51.5, lng: 0 }],
  ])('counts %s', (_name, place) => {
    expect(isPoint(place)).toBe(true)
    const named = { ...place, name: 'Extra' }
    expect(pointOf(named)).toEqual(place)
  })

  it.each([
    ['0, 0', { lat: 0, lng: 0 }],
    ['no coordinates', {}],
    ['only a latitude', { lat: 38.7 }],
    ['empty columns of the database', { lat: null, lng: null }],
    ['no number', { lat: Number.NaN, lng: 1 }],
    ['a latitude outside the globe', { lat: 91, lng: 1 }],
    ['nothing', undefined],
  ])('never counts %s', (_name, place) => {
    expect(isPoint(place)).toBe(false)
    expect(pointOf(place)).toBeUndefined()
  })
})
