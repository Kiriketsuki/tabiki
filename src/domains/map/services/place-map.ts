import 'maplibre-gl/dist/maplibre-gl.css'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { Point } from '@/shared/point'
import { onlineStyle } from './atlas'
import { mapSigns } from './map-signs'
import { followTheme } from './map-theme'
import type { SavedMap } from './saved-map'
import { loadMapFont, savedStyle } from './saved-style'

/** Where the map gets its streets from. */
export type PlaceMapSource =
  | { readonly kind: 'online'; readonly styleUrl: string }
  | { readonly kind: 'saved'; readonly map: SavedMap }

interface Options {
  readonly source: PlaceMapSource
  /** The place that the person has already. */
  readonly start?: Point
  /** Without a start, the map shows all these places. */
  readonly around: readonly Point[]
  readonly signal: AbortSignal
  readonly watchMemory: (map: MapLibreMap) => void
}

const PLACE_ZOOM = 12
/** One place alone must not fill the map with one street. */
const LARGEST_ZOOM_AROUND = 9
const WORLD = { center: [0, 20] as [number, number], zoom: 0.5 }
const EDGE_PX = 32
/** A weak signal can hold the style back for minutes. */
const STYLE_WAIT_MS = 8000

/**
 * Draws a map that a person can move, for a step in a window. The promise ends when the
 * style is there, and the streets follow. It fails when the style does not arrive. This file loads the map
 * code, so only a dynamic import may use it.
 */
export async function openPlaceMap(
  container: HTMLElement,
  { source, start, around, signal, watchMemory }: Options,
): Promise<MapLibreMap> {
  const [library] = await Promise.all([import('maplibre-gl'), loadMapFont()])
  signal.throwIfAborted()
  const local =
    source.kind === 'saved' ? savedStyle(library, source.map) : undefined
  container.replaceChildren()
  const map = new library.Map({
    container,
    style: local?.style,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    ...(start
      ? { center: [start.lng, start.lat], zoom: PLACE_ZOOM }
      : { ...WORLD }),
  })
  map.touchZoomRotate.disableRotation()
  map.keyboard.disableRotation()
  if (!start && around.length > 0) {
    const bounds = new library.LngLatBounds()
    for (const { lng, lat } of around) bounds.extend([lng, lat])
    map.fitBounds(bounds, {
      padding: EDGE_PX,
      maxZoom: LARGEST_ZOOM_AROUND,
      animate: false,
    })
  }
  if (source.kind === 'online') {
    map.setStyle(source.styleUrl, {
      transformStyle: (_, style) => onlineStyle(style),
    })
  }
  watchMemory(map)
  const stopTheme = followTheme(map, mapSigns(map))
  signal.addEventListener('abort', () => {
    stopTheme()
    map.remove()
    local?.dispose()
  })
  await new Promise<void>((resolve, reject) => {
    signal.addEventListener('abort', () =>
      reject(new Error('The person left the map.')),
    )
    const timer = setTimeout(
      () => reject(new Error('The style of the map took too long.')),
      STYLE_WAIT_MS,
    )
    map.on('remove', () => clearTimeout(timer))
    map.on('style.load', () => {
      clearTimeout(timer)
      resolve()
    })
    // A tile that does not arrive leaves a hole, and the person can still move on.
    map.on('error', (event) => {
      if (!('tile' in event))
        reject(new Error(event.error.message, { cause: event.error }))
    })
  })
  local?.bind(map)
  return map
}
