import { describe, expect, it } from 'vitest'
import { atlasLayers } from '@/domains/map/services/atlas'
import { smallMapStyle } from '@/domains/today/small-map-style'
import { DARK_MAP, DAY_MAP } from '@/styles/map-inks'

const style = (night: boolean) =>
  smallMapStyle({
    source: { type: 'vector', url: 'https://example.org' },
    next: [0, 0],
    night,
  })
const paintOf = (night: boolean, id: string) =>
  style(night).layers.find((layer) => layer.id === id)?.paint

describe('the look of the small map', () => {
  it('draws the same road map as the Plan page', () => {
    const plan = atlasLayers('tiles').map(({ id }) => id)
    expect(style(false).layers.map(({ id }) => id)).toEqual([
      'paper',
      ...plan,
      'pin-space',
    ])
  })

  it('starts with the inks of the day or of the night', () => {
    expect(paintOf(false, 'paper')).toEqual({
      'background-color': DAY_MAP.paper,
    })
    expect(paintOf(true, 'paper')).toEqual({
      'background-color': DARK_MAP.paper,
    })
    expect(paintOf(false, 'tiles-water')).toMatchObject({
      'fill-color': DAY_MAP.water,
    })
    expect(paintOf(true, 'tiles-water')).toMatchObject({
      'fill-color': DARK_MAP.water,
    })
  })

  it('reserves the place of the ring before any name', () => {
    // MapLibre places the last symbol layer first.
    expect(style(false).layers.at(-1)?.id).toBe('pin-space')
  })

  it('loads no fonts, pictures or shading from the network', () => {
    expect(style(false)).not.toHaveProperty('glyphs')
    expect(style(false)).not.toHaveProperty('sprite')
    expect(Object.values(style(false).sources).map(({ type }) => type)).toEqual(
      ['vector', 'geojson'],
    )
  })
})
