import { describe, expect, it } from 'vitest'
import { nearStops } from './near-stops'

const ids = Array.from({ length: 25 }, (_, index) => String(index + 1))

describe('nearStops', () => {
  it.each([
    ['at the start', 0, 1, '1 2 3 4 5 6 7'],
    ['in the middle', 10, 12, '9 10 11 12 13 14 15'],
    ['at the end', 23, 24, '19 20 21 22 23 24 25'],
    ['with more in sight', 4, 12, '5 6 7 8 9 10 11 12 13'],
  ])('keeps the stops around the reader %s', (_place, first, last, wanted) => {
    expect(nearStops(ids, first, last).join(' ')).toBe(wanted)
  })

  it('keeps each stop of a short day', () => {
    expect(nearStops(['a', 'b', 'c'], 2, 2)).toEqual(['a', 'b', 'c'])
    expect(nearStops([], 0, 0)).toEqual([])
  })
})
