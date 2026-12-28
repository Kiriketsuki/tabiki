import type {
  ExpressionSpecification as Expr,
  GeoJSONSourceSpecification,
  LayerSpecification,
  LineLayerSpecification,
  StyleSpecification,
  SymbolLayerSpecification,
} from 'maplibre-gl'
import { DAY_MAP, DARK_MAP } from '@/styles/map-inks'
import { MAP_CREDIT } from './map-credit'
import { PLANET } from './tile-download'

export const MAP_FONT = 'Tabiki Sans'
export const TITLE_FONT = 'Tabiki Semibold'

const zoom = (...stops: number[]): Expr => [
  'interpolate',
  ['linear'],
  ['zoom'],
  ...stops,
]
const get = (key: string): Expr => ['get', key]
const has = (key: string): Expr => ['has', key]
const is = (key: string, value: string | number): Expr => [
  '==',
  get(key),
  value,
]
const except = (key: string, value: string | number): Expr => [
  '!=',
  get(key),
  value,
]
const all = (...tests: Expr[]): Expr => ['all', ...tests]
const kinds = (...classes: string[]): Expr => [
  'in',
  get('class'),
  ['literal', classes],
]
const rank: Expr = ['to-number', get('rank'), 99]
const written: Expr = [
  'to-string',
  ['coalesce', get('name'), get('name:latin'), ''],
]
/** Thai and Lao stand next to each other in Unicode, from the first to the last sign. */
const isThaiOrLao = (sign: Expr): Expr =>
  all(['>=', sign, '\u0e00'], ['<=', sign, '\u0eff'])
/**
 * MapLibre draws each letter alone, because the map has no font server. It knows that it
 * cannot do this for Arabic, Hebrew, Khmer, Burmese and the scripts of India. For Thai and
 * Lao it says yes, and then a vowel mark gets the width of a letter (issue 532).
 */
const canDraw: Expr = all(
  ['is-supported-script', written],
  ['!', isThaiOrLao(['slice', written, 0, 1])],
  ['!', isThaiOrLao(['slice', written, -1])],
)
/** No name is better than a broken one. */
const local: Expr = [
  'case',
  canDraw,
  written,
  ['to-string', ['coalesce', get('name:latin'), '']],
]
const place: Expr = [
  'case',
  all(has('name:nonlatin'), has('name:latin'), [
    '!=',
    local,
    get('name:latin'),
  ]),
  ['concat', local, '\n', get('name:latin')],
  local,
]
const aboveGround = except('brunnel', 'tunnel')

/** Both tile sources use the same OpenMapTiles classes and the same local fonts. */
function edition(source: string, night: boolean) {
  const c = night ? DARK_MAP : DAY_MAP
  const layers: LayerSpecification[] = []
  const props = (
    id: string,
    layer: string,
    filter: Expr | null,
    minzoom: number,
  ) => ({
    id: source + '-' + id,
    source,
    'source-layer': layer,
    ...(filter ? { filter } : {}),
    minzoom,
  })
  const visibility = source === 'detail' ? 'none' : 'visible'
  function fill(
    id: string,
    layer: string,
    filter: Expr | null,
    min: number,
    color: string | Expr,
  ) {
    layers.push({
      ...props(id, layer, filter, min),
      type: 'fill',
      layout: { visibility },
      paint: {
        'fill-color': color,
        ...(id === 'water'
          ? { 'fill-outline-color': c.coast }
          : { 'fill-antialias': false }),
      },
    })
  }
  function regions(layer: string, min: number, colors: Record<string, string>) {
    const byClass = Object.entries(colors).flatMap(([classes, color]) =>
      classes.split(' ').map((key) => [key, color]),
    )
    const [[name, color], ...rest] = byClass
    fill(layer, layer, kinds(...byClass.map(([key]) => key)), min, [
      'match',
      get('class'),
      name,
      color,
      ...rest.flat(),
      c.paper,
    ])
  }
  function line(
    id: string,
    layer: string,
    filter: Expr,
    min: number,
    color: string | Expr,
    width: number | Expr,
    extra: LineLayerSpecification['paint'] = {},
    cap: 'butt' | 'round' = 'round',
  ) {
    layers.push({
      ...props(id, layer, filter, min),
      type: 'line',
      paint: { 'line-color': color, 'line-width': width, ...extra },
      layout: { visibility, 'line-cap': cap, 'line-join': 'round' },
    })
  }
  function text(
    id: string,
    layer: string,
    filter: Expr,
    min: number,
    size: number | Expr,
    color: string,
    extra: SymbolLayerSpecification['layout'] = {},
    maxzoom = 24,
    halo = c.halo,
    font = MAP_FONT,
  ) {
    layers.push({
      ...props(id, layer, filter, min),
      type: 'symbol',
      maxzoom,
      paint: {
        'text-color': color,
        'text-halo-width': 1.6,
        'text-halo-color': halo,
      },
      layout: {
        visibility,
        'text-field': place,
        'text-font': [font, 'sans-serif'],
        'text-size': size,
        'text-padding': 4,
        'text-max-width': 9,
        'text-line-height': 1.08,
        ...extra,
      },
    })
  }

  fill('parks', 'park', null, 5, c.park)
  regions('landcover', 5, {
    wood: c.wood,
    'grass grassland': c.grass,
    wetland: c.marsh,
    rock: c.rock,
    ice: c.ice,
    sand: c.sand,
  })
  line('glacier-edge', 'landcover', kinds('ice'), 9, c.coast, 0.8)
  regions('landuse', 6, {
    'residential suburb neighbourhood commercial retail': c.urban,
    'industrial port railway': c.industrial,
    'park cemetery garden recreation_ground village_green': c.park,
  })
  line(
    'streams',
    'waterway',
    kinds('stream', 'canal'),
    11,
    c.river,
    zoom(11, 0.5, 15, 1.35),
  )
  line(
    'rivers',
    'waterway',
    kinds('river'),
    5,
    c.river,
    zoom(5, 0.6, 10, 1.3, 15, 3.4),
  )
  fill('water', 'water', aboveGround, 0, c.water)
  line('shore', 'water', aboveGround, 12, c.coast, zoom(12, 0.85, 16, 1.4))
  line(
    'airport',
    'aeroway',
    kinds('runway'),
    10,
    c.secondary,
    zoom(10, 1.4, 13, 4, 16, 9),
    { 'line-opacity': 0.72 },
    'butt',
  )
  fill('buildings', 'building', null, 13, c.building)
  line(
    'border',
    'boundary',
    all(is('admin_level', 2), except('maritime', 1)),
    3,
    c.boundary,
    zoom(4, 1.4, 10, 2.2),
    { 'line-dasharray': [6, 2, 1, 2] },
    'butt',
  )
  line(
    'province',
    'boundary',
    all(is('admin_level', 4), except('maritime', 1)),
    7,
    c.boundary,
    1.1,
    { 'line-dasharray': [4, 3], 'line-opacity': 0.76 },
    'butt',
  )

  // Distant roads need just one stroke. At street scale draw the casing first.
  function road(
    id: string,
    classes: string[],
    start: number,
    stops: number[],
    color: string,
    edge: number,
    distant?: string,
  ) {
    const roads: Expr =
      id === 'roads'
        ? ['any', kinds(...classes), ['!', has('class')]]
        : kinds(...classes)
    const filter = all(
      roads,
      aboveGround,
      ['==', ['geometry-type'], 'LineString'],
      ['any', ['>=', ['zoom'], 12], except('ramp', 1)],
    )
    if (edge)
      line(
        id + '-edge',
        'transportation',
        filter,
        distant ? 11 : start,
        c.casing,
        zoom(...stops.map((n, i) => (i % 2 ? n + edge : n))),
      )
    line(
      id,
      'transportation',
      filter,
      start,
      distant && !night ? ['step', ['zoom'], distant, 11, color] : color,
      zoom(...stops),
    )
  }
  line(
    'paths',
    'transportation',
    kinds('track', 'path'),
    13,
    c.roadSmall,
    zoom(13, 0.8, 16, 1.6),
    { 'line-dasharray': [2, 2] },
    'butt',
  )
  road(
    'local',
    ['minor', 'service'],
    12,
    [12, 0.6, 14, 1.7, 17, 4],
    c.roadSmall,
    0,
  )
  road(
    'tertiary',
    ['tertiary'],
    11,
    [10, 1.1, 13, 1.6, 16, 4.8],
    c.secondary,
    0.7,
  )
  road(
    'secondary',
    ['secondary'],
    9,
    [9, 0.8, 12, 1.9, 16, 4.8],
    c.secondary,
    0.9,
    c.distantSecondary,
  )
  road(
    'primary',
    ['primary'],
    7,
    [7, 0.85, 10, 1.8, 13, 3, 16, 5.5],
    c.main,
    1.3,
    c.distantPrimary,
  )
  road(
    'roads',
    ['trunk', 'motorway'],
    5,
    [5, 1.1, 8, 1.7, 11, 2.45, 15, 5.2],
    c.road,
    1.55,
  )
  line(
    'tunnels',
    'transportation',
    all(
      kinds('trunk', 'motorway', 'primary', 'secondary'),
      is('brunnel', 'tunnel'),
    ),
    7,
    c.main,
    zoom(7, 1, 11, 1.8, 16, 4),
    { 'line-dasharray': [1.8, 1.5] },
    'butt',
  )
  const rail = all(
    kinds('rail'),
    except('service', 'yard'),
    except('service', 'siding'),
    aboveGround,
  )
  line(
    'rail',
    'transportation',
    rail,
    8,
    c.rail,
    zoom(8, 1.1, 11, 1.8, 16, 2.6),
  )
  line(
    'rail-ties',
    'transportation',
    rail,
    11,
    night ? c.casing : c.halo,
    zoom(8, 0.65, 11, 1.1, 16, 1.8),
    { 'line-dasharray': [4, 3] },
    'butt',
  )

  const follow: SymbolLayerSpecification['layout'] = {
    'symbol-placement': 'line',
    'symbol-spacing': 260,
    'text-letter-spacing': 0.08,
  }
  text(
    'streets',
    'transportation_name',
    all(has('name'), [
      'any',
      ['!', has('class')],
      kinds('motorway', 'primary', 'secondary', 'tertiary', 'trunk'),
      ['>=', ['zoom'], 14],
    ]),
    12,
    13,
    c.labelDim,
    follow,
  )
  text(
    'river-names',
    'waterway',
    all(has('name'), kinds('river')),
    7,
    15,
    c.labelWater,
    {
      ...follow,
      'symbol-spacing': 145,
      'text-padding': 2,
      'text-letter-spacing': 0.15,
    },
    24,
    c.water,
  )
  text(
    'water-names',
    'water_name',
    has('name'),
    5,
    15,
    c.labelWater,
    { 'text-letter-spacing': 0.12 },
    24,
    c.water,
  )
  text(
    'minor-places',
    'place',
    all(kinds('hamlet', 'neighbourhood'), has('name')),
    12,
    13,
    c.labelDim,
    { 'symbol-sort-key': rank, 'text-padding': 9 },
    16,
  )
  text(
    'villages',
    'place',
    all(kinds('village', 'suburb'), has('name')),
    9.25,
    13,
    c.labelDim,
    { 'symbol-sort-key': rank, 'text-padding': 10 },
    15,
  )
  text(
    'summits',
    'mountain_peak',
    all(
      kinds('peak'),
      has('name'),
      ['>=', ['to-number', get('ele'), 0], 1400],
      ['<=', rank, 2],
    ),
    7,
    13,
    c.label,
    {
      'text-field': [
        'concat',
        '▲ ',
        local,
        '\n',
        ['to-string', get('ele')],
        ' m',
      ],
      'text-padding': 8,
      'symbol-sort-key': rank,
      'text-max-width': 10,
    },
    15,
    c.halo,
    TITLE_FONT,
  )
  const ref: Expr = ['coalesce', get('route_1_ref'), get('ref'), '']
  text(
    'road-numbers',
    'transportation_name',
    all(
      has('ref'),
      kinds('motorway', 'trunk', 'primary'),
      ['==', ['geometry-type'], 'LineString'],
      ['<=', ['length', ref], 6],
    ),
    7.2,
    13,
    c.ink,
    {
      'symbol-placement': 'line-center',
      'text-field': ref,
      'text-padding': 10,
      'text-rotation-alignment': 'viewport',
      'text-keep-upright': false,
      'icon-image': 'road-number',
      'icon-text-fit': 'both',
      'icon-text-fit-padding': [0, 4, 0, 4],
      'icon-rotation-alignment': 'viewport',
    },
    14,
    c.bg,
    TITLE_FONT,
  )
  const anchors: SymbolLayerSpecification['layout'] = {
    'symbol-sort-key': rank,
    'text-variable-anchor-offset': [
      'center',
      [0, 0],
      'bottom',
      [0, -2],
      'bottom-right',
      [-1.6, -1.6],
      'bottom-left',
      [1.6, -1.6],
      'bottom-right',
      [-2.5, -3.4],
      'right',
      [-2, 0],
      'left',
      [2, 0],
      'top',
      [0, 2],
    ],
  }
  text(
    'towns',
    'place',
    all(kinds('town'), has('name')),
    7,
    14,
    c.label,
    { ...anchors, 'text-padding': 9, 'text-letter-spacing': 0.03 },
    14,
    c.halo,
    TITLE_FONT,
  )
  text(
    'place',
    'place',
    all(kinds('city'), has('name')),
    4,
    ['case', ['<=', rank, 6], 19, 15],
    c.label,
    {
      ...anchors,
      'text-transform': 'uppercase',
      'text-letter-spacing': 0.1,
      'text-padding': 6,
    },
    13,
    c.halo,
    TITLE_FONT,
  )
  return layers
}

export function atlasLayers(source: string): LayerSpecification[] {
  const layers = edition(source, false)
  const night = edition(source, true)
  for (const [i, layer] of layers.entries()) {
    // Store only paint differences. Switching editions keeps tiles and camera.
    layer.metadata = {
      night: Object.fromEntries(
        Object.entries(night[i].paint ?? {}).filter(([key]) =>
          key.endsWith('-color'),
        ),
      ),
    }
  }
  return layers
}

export const land: LayerSpecification = {
  id: 'paper',
  type: 'background',
  paint: { 'background-color': DAY_MAP.paper },
}

/**
 * The tiles end at 180 degrees, so the water has an edge there and gets the line of a
 * coast. This strip covers it. It leaves out the land at 180 degrees, which is Fiji
 * and the far north and south.
 */
const DATE_LINE = 'date-line'
const SEA_AT_THE_DATE_LINE: readonly [number, number][] = [
  [65, -15.5],
  [-17.5, -77],
]
const dateLineSource: GeoJSONSourceSpecification = {
  type: 'geojson',
  data: {
    type: 'MultiLineString',
    coordinates: SEA_AT_THE_DATE_LINE.flatMap(([north, south]) =>
      [-180, 180].map((lng) => [
        [lng, north],
        [lng, south],
      ]),
    ),
  },
}
/** Puts the strip on each water, below the roads and the names. */
function coverDateLine(
  layers: readonly LayerSpecification[],
): LayerSpecification[] {
  return layers.flatMap((layer) => {
    if (!layer.id.endsWith('-shore')) return [layer]
    const strip: LineLayerSpecification = {
      id: layer.id.replace('shore', DATE_LINE),
      type: 'line',
      source: DATE_LINE,
      paint: { 'line-color': DAY_MAP.water, 'line-width': 4 },
      metadata: { night: { 'line-color': DARK_MAP.water } },
    }
    return [layer, strip]
  })
}

/** Adds the strip to a style that shows the whole world. */
export function withoutDateLine(style: StyleSpecification): StyleSpecification {
  return {
    ...style,
    sources: { ...style.sources, [DATE_LINE]: dateLineSource },
    layers: coverDateLine(style.layers),
  }
}

/** Both editions reserve the same space for credit, including when the line wraps. */
export function onlineStyle(style: StyleSpecification): StyleSpecification {
  const source = style.sources.openmaptiles
  if (source?.type !== 'vector') return style
  return withoutDateLine({
    version: 8,
    sources: {
      openmaptiles:
        source.url === PLANET && !source.attribution
          ? { ...source, attribution: MAP_CREDIT }
          : source,
    },
    layers: [land, ...atlasLayers('openmaptiles')],
  })
}
