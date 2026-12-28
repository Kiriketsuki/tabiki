import 'maplibre-gl/dist/maplibre-gl.css'
import type { Map as MapLibreMap, VectorSourceSpecification } from 'maplibre-gl'
import { readTile } from '@/domains/map/services/saved-map'
import { loadMapFont, MAP_FONT } from '@/domains/map/services/saved-style'
import { onMemoryGone } from '@/domains/map/utils/drawing-memory'
import { mapColours, PIN_SPACE_IMAGE, smallMapStyle } from './small-map-style'
import type { Rgb } from './small-map-style'
import type { SmallMapView, TileSource } from './small-map-view'
import type { Point } from '@/shared/point'

const ONLINE_TILES = 'https://tiles.openfreemap.org/planet'
const PIN_WIDTH = 44
const PIN_HEIGHT = 48

/**
 * Draws one still picture into the container. The promise ends when the picture
 * is complete. It fails when a tile does not arrive. This file loads the map
 * code, so only a dynamic import may use it.
 */
export async function drawSmallMap(
  container: HTMLElement,
  { view, source }: { view: SmallMapView; source: TileSource },
  next: Point,
  signal: AbortSignal,
  drawAgain: () => void,
): Promise<void> {
  const [library] = await Promise.all([import('maplibre-gl'), loadMapFont()])
  signal.throwIfAborted()
  const tiles = openTiles(library, source)
  const map = new library.Map({
    container,
    interactive: false,
    attributionControl: false,
    fadeDuration: 0,
    center: [view.center.lng, view.center.lat],
    zoom: view.zoom,
    style: smallMapStyle({
      colours: mapColours({
        ink: tokenColour('--color-ink'),
        paper: tokenColour('--color-bg'),
        water: tokenColour('--color-accent-info'),
        park: tokenColour('--color-accent-success'),
      }),
      source: tiles.source,
      font: MAP_FONT,
      next: [next.lng, next.lat],
      hasTwoPins: view.now !== undefined,
    }),
  })
  onMemoryGone(map, drawAgain)
  signal.addEventListener('abort', () => {
    map.remove()
    tiles.close()
  })
  map.on('styleimagemissing', ({ id }) => {
    if (id === PIN_SPACE_IMAGE) map.addImage(id, emptyPicture())
  })
  await pictureOf(map)
}

function pictureOf(map: MapLibreMap): Promise<void> {
  return new Promise((resolve, reject) => {
    map.on('idle', () => resolve())
    map.on('error', ({ error }) => {
      reject(new Error(error.message, { cause: error }))
    })
  })
}

function openTiles(
  library: typeof import('maplibre-gl'),
  source: TileSource,
): { readonly source: VectorSourceSpecification; close(): void } {
  if (source.kind === 'online') {
    return { source: { type: 'vector', url: ONLINE_TILES }, close: () => {} }
  }
  const { map } = source
  const protocol = `tabiki-today-${crypto.randomUUID()}`
  library.addProtocol(protocol, async ({ url }) => {
    const key = new URL(url).pathname.slice(1)
    const data = await readTile(map, key)
    if (!data) throw new Error(`The saved map lacks tile ${key}.`)
    return { data }
  })
  return {
    source: {
      type: 'vector',
      tiles: [`${protocol}://saved/{z}/{x}/{y}`],
      maxzoom: map.maxZoom,
    },
    close: () => library.removeProtocol(protocol),
  }
}

/** The browser converts each colour form of the tokens to sRGB. */
function tokenColour(name: string): Rgb {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('This browser cannot read colours.')
  context.fillStyle = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim()
  context.fillRect(0, 0, 1, 1)
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data
  return [red, green, blue]
}

function emptyPicture(): {
  readonly width: number
  readonly height: number
  readonly data: Uint8Array
} {
  return {
    width: PIN_WIDTH,
    height: PIN_HEIGHT,
    data: new Uint8Array(PIN_WIDTH * PIN_HEIGHT * 4),
  }
}
