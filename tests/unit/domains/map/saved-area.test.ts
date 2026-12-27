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
    [point(0)],
  )
  expect(area.missing).toEqual(['missing', 'invalid'])
  expect(area.tiles).toContain('9/256/256')
  expect(area.tiles.every((key) => Number(key.split('/')[0]) <= 9)).toBe(true)
  expect(selectArea([]).tiles).toEqual([])
})

it('bounds work for a large area and clips polar rows', () => {
  const area = selectArea([], [point(0, 90), point(150, -90)])
  expect(area.tooLarge).toBe(true)
  expect(area.tiles).toHaveLength(3001)
  for (const key of area.tiles) {
    const [z, x, y] = key.split('/').map(Number)
    expect(Math.min(x, y)).toBeGreaterThanOrEqual(0)
    expect(Math.max(x, y)).toBeLessThan(2 ** z)
  }
})
