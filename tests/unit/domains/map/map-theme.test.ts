import { MAP_CREDIT } from '@/domains/map/services/map-credit'
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { atlasLayers, onlineStyle } from '@/domains/map/services/atlas'
import { afterEach, describe, expect, it } from 'vitest'
import type { MultiLineString } from 'geojson'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { DARK_MAP, followTheme } from '@/domains/map/services/map-theme'
import { DAY_MAP } from '@/styles/map-inks'
import { ROUTE_LAYER_IDS } from '@/domains/map/utils/layer-ids'

type Layer = {
  id: string
  type: string
  'source-layer'?: string
  paint: Record<string, unknown>
}

function fakeMap(layers: Layer[]) {
  const listeners = new Set<() => void>()
  let writes = 0
  const find = (id: string) => layers.find((layer) => layer.id === id)!
  const map = {
    getStyle: () => ({ layers }),
    getPaintProperty: (id: string, name: string) => find(id).paint[name],
    setPaintProperty: (id: string, name: string, value: unknown) => {
      writes++
      find(id).paint[name] = value
      listeners.forEach((listener) => listener())
    },
    on: (_: string, listener: () => void) => listeners.add(listener),
    off: (_: string, listener: () => void) => listeners.delete(listener),
  }
  return {
    map: map as unknown as MapLibreMap,
    paint: (id: string) => find(id).paint,
    styleChanged: () => listeners.forEach((listener) => listener()),
    writes: () => writes,
    listeners,
  }
}

const layer = (
  id: string,
  type: string,
  source: string | undefined,
  paint: Record<string, unknown>,
): Layer => ({ id, type, 'source-layer': source, paint: { ...paint } })

const positron = () => [
  layer('background', 'background', undefined, {
    'background-color': 'rgb(242,243,240)',
  }),
  layer('water', 'fill', 'water', { 'fill-color': 'rgb(194,200,202)' }),
  layer('highway_major_inner', 'line', 'transportation', {
    'line-color': '#fff',
  }),
  layer('label_city', 'symbol', 'place', { 'text-color': '#000' }),
  layer('highway-shield-non-us', 'symbol', 'transportation_name', {}),
]

const theme = async (value: string) => {
  document.documentElement.setAttribute('data-theme', value)
  // The observer reports in a microtask.
  await Promise.resolve()
}

describe('followTheme', () => {
  afterEach(() => document.documentElement.removeAttribute('data-theme'))

  it('leaves the light map as its style made it', async () => {
    await theme('light')
    const fake = fakeMap(positron())

    followTheme(fake.map)

    expect(fake.writes()).toBe(0)
  })

  it('darkens an open map and gives its colours back', async () => {
    await theme('light')
    const fake = fakeMap(positron())
    followTheme(fake.map)

    await theme('dark')
    expect(fake.paint('background')['background-color']).toBe(DARK_MAP.paper)
    expect(fake.paint('water')['fill-color']).toBe(DARK_MAP.water)
    expect(fake.paint('highway_major_inner')['line-color']).toBe(DARK_MAP.road)
    expect(fake.paint('label_city')['text-color']).toBe(DARK_MAP.label)
    expect(fake.paint('highway-shield-non-us')).toEqual({})
    // Without this, a dark map fades in from its light colours.
    expect(fake.paint('water')['fill-color-transition']).toEqual({
      duration: 0,
    })

    await theme('light')
    expect(fake.paint('water')['fill-color']).toBe('rgb(194,200,202)')
    expect(fake.paint('label_city')['text-color']).toBe('#000')
  })

  it('darkens a layer that arrives later, such as a route', async () => {
    await theme('dark')
    const layers = positron()
    const fake = fakeMap(layers)
    followTheme(fake.map)

    layers.push(
      layer(ROUTE_LAYER_IDS.activeSolid, 'line', undefined, {
        'line-color': '#1d4ed8',
      }),
      layer('stops-name', 'symbol', undefined, { 'text-color': '#392a20' }),
    )
    fake.styleChanged()

    expect(fake.paint(ROUTE_LAYER_IDS.activeSolid)['line-color']).toBe(
      DARK_MAP.route,
    )
    expect(fake.paint('stops-name')['text-color']).toBe(DARK_MAP.label)
  })

  it('stops when the map goes away', async () => {
    await theme('light')
    const fake = fakeMap(positron())
    const stop = followTheme(fake.map)

    stop()
    await theme('dark')

    expect(fake.writes()).toBe(0)
    expect(fake.listeners.size).toBe(0)
  })
})

function luminance(hex: string): number {
  return [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
}

const contrast = (a: string, b: string) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

describe('dark map colours', () => {
  const grounds = ['paper', 'park', 'water', 'building'] as const

  it.each(['label', 'labelDim', 'labelWater'] as const)(
    '%s reads on every ground at 4.5 to 1',
    (name) => {
      for (const ground of grounds)
        expect(contrast(DARK_MAP[name], DARK_MAP[ground])).toBeGreaterThan(4.5)
    },
  )

  it.each(['route', 'routeOff'] as const)(
    '%s shows on every ground at 3 to 1',
    (name) => {
      for (const ground of grounds)
        expect(contrast(DARK_MAP[name], DARK_MAP[ground])).toBeGreaterThan(3)
    },
  )
})

describe('the printed map', () => {
  it('draws the same classes online, from the overview and from saved detail', () => {
    const style = onlineStyle({
      version: 8,
      sources: {
        openmaptiles: {
          type: 'vector',
          url: 'https://tiles.openfreemap.org/planet',
        },
      },
      layers: [],
    })
    expect(style.glyphs).toBeUndefined()
    expect(style.sprite).toBeUndefined()
    expect(style.sources.openmaptiles).toMatchObject({
      attribution: MAP_CREDIT,
    })
    expect(MAP_CREDIT).toContain('https://www.openstreetmap.org/copyright')
    const live = style.layers
      .slice(1)
      .filter(({ id }) => id !== 'openmaptiles-date-line')
    expect(live.length).toBeGreaterThan(0)
    expect(validateStyleMin(style)).toEqual([])
    for (const source of ['overview', 'detail']) {
      const copy = atlasLayers(source).map((l) => ({
        ...l,
        id: l.id.replace(source + '-', 'openmaptiles-'),
        source: 'openmaptiles',
        layout: { ...('layout' in l ? l.layout : {}), visibility: 'visible' },
      }))
      expect(copy).toEqual(live)
    }
  })

  it('covers the edge of the water at 180 degrees, and no land there', () => {
    const { layers, sources } = onlineStyle({
      version: 8,
      sources: { openmaptiles: { type: 'vector', url: 'https://a.example' } },
      layers: [],
    })
    const ids = layers.map(({ id }) => id)
    expect(ids.indexOf('openmaptiles-date-line')).toBe(
      ids.indexOf('openmaptiles-shore') + 1,
    )
    const strip = layers.find(({ id }) => id === 'openmaptiles-date-line')
    expect(strip).toMatchObject({
      paint: { 'line-color': DAY_MAP.water },
      metadata: { night: { 'line-color': DARK_MAP.water } },
    })
    const { data } = sources['date-line'] as { data: MultiLineString }
    const isCovered = (lat: number) =>
      data.coordinates.some(
        ([[, north], [, south]]) => lat < north && lat > south,
      )
    // The sea of the north, of the south and beside New Zealand.
    for (const lat of [50, 0, -40, -70]) expect(isCovered(lat)).toBe(true)
    // Chukotka, Taveuni in Fiji and the ice of the Antarctic.
    for (const lat of [68, -16.8, -80]) expect(isCovered(lat)).toBe(false)
  })
})
