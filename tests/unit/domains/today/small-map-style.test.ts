import { describe, expect, it } from 'vitest'
import {
  contrast,
  mapColours,
  smallMapStyle,
} from '@/domains/today/small-map-style'

// The tokens of the two themes, converted from oklch.
const LIGHT = {
  ink: [48, 29, 13],
  paper: [247, 238, 226],
  water: [34, 101, 160],
  park: [30, 116, 51],
} as const
const DARK = {
  ink: [231, 221, 208],
  paper: [36, 31, 27],
  water: [97, 155, 217],
  park: [105, 171, 111],
} as const

describe('the look of the small map', () => {
  it.each([
    ['light', LIGHT, 8.1],
    ['dark', DARK, 5.9],
  ] as const)(
    'gives main streets the contrast of the design: %s',
    (_n, theme, expected) => {
      const { street, lane, paper } = mapColours(theme)
      expect(contrast(street, paper)).toBeCloseTo(expected, 0)
      expect(contrast(lane, paper)).toBeGreaterThanOrEqual(3)
      expect(contrast(lane, paper)).toBeLessThan(contrast(street, paper))
    },
  )

  const style = (hasTwoPins: boolean) =>
    smallMapStyle({
      colours: mapColours(LIGHT),
      source: { type: 'vector', url: 'https://example.org' },
      font: 'Test Font',
      next: [0, 0],
      hasTwoPins,
    })
  const layerIds = (hasTwoPins: boolean) =>
    style(hasTwoPins).layers.map(({ id }) => id)

  it('hides small streets when there are two pins', () => {
    expect(layerIds(false)).toContain('lanes')
    expect(layerIds(true)).not.toContain('lanes')
    expect(layerIds(true)).toContain('streets')
  })

  it('never shows a metro tunnel', () => {
    const rails = style(false).layers.find(({ id }) => id === 'rails')
    expect(JSON.stringify(rails)).toContain('["!=",["get","brunnel"],"tunnel"]')
    expect(JSON.stringify(rails)).not.toContain('transit')
  })

  it('writes street names at 14 px and reserves the place of the pin first', () => {
    const { layers } = style(false)
    const names = layers.find(({ id }) => id === 'street-names')
    expect(names?.layout).toMatchObject({
      'text-size': 14,
      'text-font': ['Test Font', 'sans-serif'],
    })
    // MapLibre places the last symbol layer first.
    expect(layers.at(-1)?.id).toBe('pin-space')
  })

  it('loads no fonts, pictures or shading from the network', () => {
    expect(style(false)).not.toHaveProperty('glyphs')
    expect(style(false)).not.toHaveProperty('sprite')
    expect(Object.values(style(false).sources).map(({ type }) => type)).toEqual(
      ['vector', 'geojson'],
    )
  })
})
