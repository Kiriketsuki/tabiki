import { MAP_CREDIT } from './map-credit'
import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl'
import font from '@fontsource/source-sans-3/files/source-sans-3-latin-400-normal.woff2?url'
import titleFont from '@fontsource/source-sans-3/files/source-sans-3-latin-600-normal.woff2?url'
import {
  atlasLayers,
  land,
  MAP_FONT,
  TITLE_FONT,
  withoutDateLine,
} from './atlas'
import { openTileReader, tileKeyOf, type SavedMap } from './saved-map'
import { PLANET, validTile } from './tile-download'

export { MAP_FONT }
/** OpenFreeMap serves only its own fonts, and answers 404 for others. */
export const ONLINE_MAP_FONT = 'Noto Sans Bold'

let fontReady: Promise<void> | undefined
export function loadMapFont() {
  return (fontReady ??= Promise.all(
    [
      [MAP_FONT, font],
      [TITLE_FONT, titleFont],
    ].map(async ([name, url]) => {
      document.fonts.add(await new FontFace(name, `url("${url}")`).load())
    }),
  )
    .then(() => undefined)
    .catch(() => {
      fontReady = undefined
    }))
}

export function savedStyle(lib: typeof import('maplibre-gl'), map: SavedMap) {
  const protocol = 'tabiki-' + crypto.randomUUID()
  const detailPrefix = protocol + '://detail/'
  const available = new Set(map.tiles)
  const tiles = openTileReader(map)
  const overview = atlasLayers('overview')
  const detail = atlasLayers('detail')
  const printed = [...overview, ...detail]
  const style: StyleSpecification = withoutDateLine({
    version: 8,
    sources: {
      overview: {
        type: 'vector',
        tiles: [protocol + '://overview/{z}/{x}/{y}'],
        maxzoom: map.overviewZoom,
        attribution: MAP_CREDIT,
      },
      detail: {
        type: 'vector',
        tiles: [detailPrefix + '{z}/{x}/{y}'],
        maxzoom: map.maxZoom,
        attribution: MAP_CREDIT,
      },
    },
    // The names of both sources stand on top, so a route can lie below them.
    layers: [
      land,
      ...printed.filter(({ type }) => type !== 'symbol'),
      ...printed.filter(({ type }) => type === 'symbol'),
    ],
  })
  let instance: MapLibreMap | undefined
  let showingDetail = false
  const failed = new Set<string>()
  function update() {
    if (!instance) return
    const visible = instance.coveringTiles({
      tileSize: 512,
      maxzoom: map.maxZoom,
    })
    const covered =
      visible.length > 0 &&
      visible.every(
        ({ canonical: { z, x, y } }) =>
          z > map.overviewZoom &&
          (available.has(`${z}/${x}/${y}`) ||
            (navigator.onLine && !failed.has(`${z}/${x}/${y}`))),
      )
    if (covered === showingDetail) return
    showingDetail = covered
    for (const layer of overview)
      instance.setLayoutProperty(
        layer.id,
        'visibility',
        covered ? 'none' : 'visible',
      )
    for (const layer of detail)
      instance.setLayoutProperty(
        layer.id,
        'visibility',
        covered ? 'visible' : 'none',
      )
  }
  function reconnect() {
    failed.clear()
    instance?.refreshTiles('detail')
    update()
  }
  lib.addProtocol(protocol, async ({ url }, controller) => {
    const key = tileKeyOf(url)
    const data = available.has(key)
      ? await tiles.read(key).catch(() => null)
      : null
    controller.signal.throwIfAborted()
    if (data) return { data }
    available.delete(key)
    if (
      url.startsWith(detailPrefix) &&
      validTile(key) &&
      navigator.onLine &&
      !failed.has(key)
    ) {
      try {
        const response = await fetch(`${PLANET}/${map.version}/${key}.pbf`, {
          signal: controller.signal,
          referrerPolicy: 'strict-origin',
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
        })
        if (response.status === 204 || response.status === 404)
          return { data: new ArrayBuffer(0) }
        if (response.ok) return { data: await response.arrayBuffer() }
      } catch {
        controller.signal.throwIfAborted()
      }
      failed.add(key)
    }
    update()
    return { data: new ArrayBuffer(0) }
  })
  return {
    style,
    bind(value: MapLibreMap) {
      instance = value
      value.on('move', update)
      window.addEventListener('offline', update)
      window.addEventListener('online', reconnect)
      update()
    },
    dispose() {
      window.removeEventListener('offline', update)
      window.removeEventListener('online', reconnect)
      instance?.off('move', update)
      instance = undefined
      lib.removeProtocol(protocol)
    },
  }
}
