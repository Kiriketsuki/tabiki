import 'maplibre-gl/dist/maplibre-gl.css'
import type { Map as MapLibreMap, VectorSourceSpecification } from 'maplibre-gl'
import { openTileReader, tileKeyOf } from '@/domains/map/services/saved-map'
import { mapSigns } from '@/domains/map/services/map-signs'
import { loadMapFont } from '@/domains/map/services/saved-style'
import { PIN_SPACE_IMAGE, smallMapStyle } from './small-map-style'
import type { SmallMapView, TileSource } from './small-map-view'
import type { Point } from '@/shared/point'

const ONLINE_TILES = 'https://tiles.openfreemap.org/planet'
const PIN_SPACE_PX = 48

/**
 * Draws one still picture into the container. The promise ends when the picture
 * is complete. It fails when a tile does not arrive. This file loads the map
 * code, so only a dynamic import may use it.
 */
export async function drawSmallMap(
  container: HTMLElement,
  { view, source }: { view: SmallMapView; source: TileSource },
  next: Point,
  night: boolean,
  signal: AbortSignal,
  watchMemory: (map: MapLibreMap) => void,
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
      source: tiles.source,
      next: [next.lng, next.lat],
      night,
    }),
  })
  watchMemory(map)
  signal.addEventListener('abort', () => {
    map.remove()
    tiles.close()
  })
  mapSigns(map)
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
  const tiles = openTileReader(map)
  const protocol = `tabiki-today-${crypto.randomUUID()}`
  library.addProtocol(protocol, async ({ url }) => {
    const key = tileKeyOf(url)
    const data = await tiles.read(key)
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

function emptyPicture(): {
  readonly width: number
  readonly height: number
  readonly data: Uint8Array
} {
  return {
    width: PIN_SPACE_PX,
    height: PIN_SPACE_PX,
    data: new Uint8Array(PIN_SPACE_PX * PIN_SPACE_PX * 4),
  }
}
