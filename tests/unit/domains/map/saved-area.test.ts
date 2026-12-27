import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { parseDay } from '@/lib/trkip-format/parser/day-parser'
import { selectArea } from '@/domains/map/services/saved-area'

const days = Array.from(
  { length: 7 },
  (_, i) =>
    parseDay(
      readFileSync(`tests/fixtures/portugal-sample/day-${i + 1}.trkip`, 'utf8'),
    ).data!,
)
const point = (lng: number, lat = 0) => ({ lat, lng })

it('estimates the Portugal sample without a network request', () => {
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('unexpected'))
  try {
    const area = selectArea(days)
    expect(area.tiles).toHaveLength(224)
    expect(area.overviewZoom).toBe(9)
    expect(new Set(area.tiles).size).toBe(224)
    expect(area.stops).toHaveLength(26)
    expect(area.downloadBytes).toBe(20663735)
    expect(area.storageBytes).toBe(33697308)
    expect(selectArea([...days, ...days], area.stops)).toEqual(area)
    expect(selectArea(days, [], [], 13).tiles).toHaveLength(141)
    expect(fetch).not.toHaveBeenCalled()
  } finally {
    fetch.mockRestore()
  }
})

it('wraps both detail and overview across the date line', () => {
  const { tiles } = selectArea([], [point(179.999), point(-179.999)])
  expect(tiles.length).toBeLessThan(120)
  expect(tiles).toContain('14/0/8192')
  expect(tiles).toContain('14/16383/8192')
  expect(tiles).toContain('9/0/256')
  expect(tiles).toContain('9/511/256')
})

it('flags missing stops and uses destinations only for overview', () => {
  const area = selectArea(
    [{ items: [{ id: 'missing' }, { id: 'invalid', location: point(5, 91) }] }],
    [],
    [point(0.1), point(0)],
  )
  expect(area.missing).toEqual(['missing', 'invalid'])
  expect(area.tiles).toContain('9/256/256')
  expect(area.tiles.every((key) => Number(key.split('/')[0]) <= 9)).toBe(true)
  expect(selectArea([]).tiles).toEqual([])
})

const singapore = point(103.9915, 1.3644)
const lisbon = point(-9.1342, 38.7742)
it.each([
  {
    name: 'Singapore and Japan',
    pins: [
      singapore,
      point(140.3929, 35.772),
      point(139.7671, 35.6812),
      point(135.7681, 35.0116),
      point(135.5023, 34.6937),
      point(139.7798, 35.5494),
    ],
    zoom: 6,
    count: 289,
  },
  {
    name: 'Singapore and Portugal',
    pins: [singapore, lisbon, point(-8.6291, 41.1579)],
    zoom: 5,
    count: 237,
  },
  {
    name: 'London, Lisbon and Barcelona',
    pins: [point(-0.4543, 51.47), lisbon, point(2.1686, 41.3874)],
    zoom: 8,
    count: 383,
  },
])('keeps a continuous overview for $name', ({ pins, zoom, count }) => {
  const area = selectArea([], pins)
  expect(area.overviewZoom).toBe(zoom)
  expect(area.tiles).toHaveLength(count)
  expect(
    area.tiles.filter((key) => Number(key.split('/')[0]) <= zoom).length,
  ).toBeLessThanOrEqual(300)
})

it('bounds work for a large area and clips polar rows', () => {
  const area = selectArea(
    [],
    [
      point(0, 90),
      point(150, -90),
      ...Array.from({ length: 360 }, (_, i) => point(i - 180)),
    ],
  )
  expect(area.tooLarge).toBe(true)
  expect(area.tiles).toHaveLength(3001)
  for (const key of area.tiles) {
    const [z, x, y] = key.split('/').map(Number)
    expect(Math.min(x, y)).toBeGreaterThanOrEqual(0)
    expect(Math.max(x, y)).toBeLessThan(2 ** z)
  }
})
