import type {
  LayerSpecification,
  SourceSpecification,
  StyleSpecification,
} from 'maplibre-gl'

/** Red, green and blue from 0 to 255. MapLibre does not read oklch colours. */
export type Rgb = readonly [number, number, number]

export interface ThemeColours {
  readonly ink: Rgb
  readonly paper: Rgb
  readonly water: Rgb
  readonly park: Rgb
}

export interface MapColours {
  readonly ink: Rgb
  readonly paper: Rgb
  readonly street: Rgb
  readonly lane: Rgb
  readonly water: Rgb
  readonly park: Rgb
}

interface StyleOptions {
  readonly colours: MapColours
  readonly source: SourceSpecification
  readonly font: string
  /** Longitude and latitude of the pin. Street names keep away from it. */
  readonly next: readonly [number, number]
  readonly hasTwoPins: boolean
}

export const PIN_SPACE_IMAGE = 'pin-space'

const DARK_PAPER_BELOW = 0.2
const STREETS = [
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
] as const
const LANES = ['minor', 'service', 'path', 'track'] as const

/** Ink on paper: each line is ink that lets some paper through. */
export function mapColours(theme: ThemeColours): MapColours {
  const { ink, paper, water, park } = theme
  const isDark = luminance(paper) < DARK_PAPER_BELOW
  return {
    ink,
    paper,
    street: mix(ink, paper, isDark ? 0.65 : 0.82),
    lane: mix(ink, paper, isDark ? 0.42 : 0.52),
    water: mix(water, paper, 0.25),
    park: mix(park, paper, 0.2),
  }
}

export function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** The style uses the tile names of OpenMapTiles, which OpenFreeMap serves. */
export function smallMapStyle(options: StyleOptions): StyleSpecification {
  const { colours, source, next, hasTwoPins } = options
  return {
    version: 8,
    sources: {
      tiles: source,
      pin: {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: [...next] },
        },
      },
    },
    layers: [
      {
        id: 'paper',
        type: 'background',
        paint: { 'background-color': css(colours.paper) },
      },
      area('parks', 'park', colours.park),
      area('green', 'landcover', colours.park, [
        'in',
        ['get', 'class'],
        ['literal', ['grass', 'wood']],
      ]),
      area('water', 'water', colours.water),
      ...(hasTwoPins ? [] : [road('lanes', LANES, colours.lane, 1.2)]),
      rails(colours.lane),
      road('streets', STREETS, colours.street, 2.6),
      streetNames(options),
      pinSpace(),
    ],
  }
}

function area(
  id: string,
  layer: string,
  colour: Rgb,
  filter?: unknown[],
): LayerSpecification {
  return {
    id,
    type: 'fill',
    source: 'tiles',
    'source-layer': layer,
    ...(filter ? { filter } : {}),
    paint: { 'fill-color': css(colour) },
  } as LayerSpecification
}

function road(
  id: string,
  classes: readonly string[],
  colour: Rgb,
  width: number,
): LayerSpecification {
  return {
    id,
    type: 'line',
    source: 'tiles',
    'source-layer': 'transportation',
    filter: ['in', ['get', 'class'], ['literal', [...classes]]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': css(colour), 'line-width': width },
  }
}

function rails(colour: Rgb): LayerSpecification {
  return {
    id: 'rails',
    type: 'line',
    source: 'tiles',
    'source-layer': 'transportation',
    filter: [
      'all',
      ['==', ['get', 'class'], 'rail'],
      ['!=', ['get', 'brunnel'], 'tunnel'],
    ],
    paint: {
      'line-color': css(colour),
      'line-width': 2,
      'line-dasharray': [3, 2],
    },
  }
}

function streetNames({
  colours,
  font,
  hasTwoPins,
}: StyleOptions): LayerSpecification {
  const classes = hasTwoPins ? [...STREETS] : [...STREETS, 'minor']
  return {
    id: 'street-names',
    type: 'symbol',
    source: 'tiles',
    'source-layer': 'transportation_name',
    filter: ['in', ['get', 'class'], ['literal', classes]],
    layout: {
      'symbol-placement': 'line',
      'text-field': ['get', 'name'],
      'text-font': [font, 'sans-serif'],
      'text-size': 14,
    },
    paint: {
      'text-color': css(colours.ink),
      'text-halo-color': css(colours.paper),
      'text-halo-width': 2,
    },
  }
}

/** An empty picture. The page draws the pin itself, above the map. */
function pinSpace(): LayerSpecification {
  return {
    id: 'pin-space',
    type: 'symbol',
    source: 'pin',
    layout: {
      'icon-image': PIN_SPACE_IMAGE,
      'icon-anchor': 'bottom',
      'icon-allow-overlap': true,
    },
  }
}

function mix(front: Rgb, back: Rgb, share: number): Rgb {
  const part = (i: 0 | 1 | 2): number =>
    Math.round(front[i] * share + back[i] * (1 - share))
  return [part(0), part(1), part(2)]
}

function luminance(colour: Rgb): number {
  const [red, green, blue] = colour.map((value) => {
    const share = value / 255
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function css([red, green, blue]: Rgb): string {
  return `rgb(${red}, ${green}, ${blue})`
}
