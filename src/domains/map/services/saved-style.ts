import type {
  Map as MapLibreMap,
  LayerSpecification,
  StyleSpecification,
} from 'maplibre-gl'
import font from '@fontsource/source-sans-3/files/source-sans-3-latin-400-normal.woff2?url'
import { readTile, type SavedMap } from './saved-map'
import { validTile } from './tile-download'

export const MAP_FONT = 'Tabiki Sans'
/** OpenFreeMap serves only its own fonts, and answers 404 for others. */
export const ONLINE_MAP_FONT = 'Noto Sans Bold'
const credit =
  '<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://www.openmaptiles.org/">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>'

let fontReady: Promise<void> | undefined
export function loadMapFont() {
  return (fontReady ??= new FontFace(MAP_FONT, `url("${font}")`)
    .load()
    .then((face) => {
      document.fonts.add(face)
    })
    .catch(() => {
      fontReady = undefined
    }))
}

function layers(source: string): LayerSpecification[] {
  const visibility = source === 'overview' ? 'visible' : 'none'
  return [
    {
      id: source + '-parks',
      type: 'fill',
      source,
      'source-layer': 'park',
      layout: { visibility },
      paint: { 'fill-color': '#d6e1c9' },
    },
    {
      id: source + '-water',
      type: 'fill',
      source,
      'source-layer': 'water',
      layout: { visibility },
      paint: { 'fill-color': '#adcbd5' },
    },
    {
      id: source + '-buildings',
      type: 'fill',
      source,
      'source-layer': 'building',
      layout: { visibility },
      paint: { 'fill-color': '#ded1bc' },
    },
    {
      id: source + '-roads',
      type: 'line',
      source,
      'source-layer': 'transportation',
      layout: { visibility },
      paint: {
        'line-color': '#aa9277',
        'line-width': [
          'interpolate',
          ['linear'],
          ['zoom'],
          5,
          0.6,
          14,
          2,
          18,
          6,
        ],
      },
    },
    ...['place', 'transportation_name'].map(
      (layer): LayerSpecification => ({
        id: source + '-' + layer,
        type: 'symbol',
        source,
        'source-layer': layer,
        layout: {
          visibility,
          'symbol-placement': layer === 'place' ? 'point' : 'line',
          'text-field': ['get', 'name'],
          'text-font': [MAP_FONT, 'sans-serif'],
          'text-size': layer === 'place' ? 16 : 14,
        },
        paint: {
          'text-color': '#392a20',
          'text-halo-color': '#faf4e7',
          'text-halo-width': 1.5,
        },
      }),
    ),
  ]
}

export function savedStyle(lib: typeof import('maplibre-gl'), map: SavedMap) {
  const protocol = 'tabiki-' + crypto.randomUUID()
  const detailPrefix = protocol + '://detail/'
  const available = new Set(map.tiles)
  const overview = layers('overview')
  const detail = layers('detail')
  const style: StyleSpecification = {
    version: 8,
    sources: {
      overview: {
        type: 'vector',
        tiles: [protocol + '://overview/{z}/{x}/{y}'],
        maxzoom: map.overviewZoom,
        attribution: credit,
      },
      detail: {
        type: 'vector',
        tiles: [detailPrefix + '{z}/{x}/{y}'],
        maxzoom: map.maxZoom,
        attribution: credit,
      },
    },
    layers: [
      {
        id: 'paper',
        type: 'background',
        paint: { 'background-color': '#f4eddf' },
      },
      ...overview,
      ...detail,
    ],
  }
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
    const key = new URL(url).pathname.slice(1)
    const data = available.has(key)
      ? await readTile(map, key).catch(() => null)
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
        const response = await fetch(
          `https://tiles.openfreemap.org/planet/${map.version}/${key}.pbf`,
          {
            signal: controller.signal,
            referrerPolicy: 'strict-origin',
            credentials: 'omit',
            cache: 'no-store',
            redirect: 'error',
          },
        )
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
