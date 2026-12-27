import type {
  Map as MapLibreMap,
  LayerSpecification,
  StyleSpecification,
} from 'maplibre-gl'
import font from '@fontsource/source-sans-3/files/source-sans-3-latin-400-normal.woff2?url'
import { readTile, type SavedMap } from './saved-map'

export const MAP_FONT = 'Tabiki Sans'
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
  const tiles = [protocol + '://tile/{z}/{x}/{y}']
  const available = new Set(map.tiles)
  const overview = layers('overview')
  const detail = layers('detail')
  const style: StyleSpecification = {
    version: 8,
    sources: {
      overview: {
        type: 'vector',
        tiles,
        maxzoom: map.overviewZoom,
        attribution: credit,
      },
      detail: {
        type: 'vector',
        tiles,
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
          z > map.overviewZoom && available.has(`${z}/${x}/${y}`),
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
  lib.addProtocol(protocol, async ({ url }, controller) => {
    const key = url.slice((protocol + '://tile/').length)
    const data = available.has(key)
      ? await readTile(map, key).catch(() => null)
      : null
    controller.signal.throwIfAborted()
    if (!data && available.delete(key)) update()
    return { data: data ?? new ArrayBuffer(0) }
  })
  return {
    style,
    bind(value: MapLibreMap) {
      instance = value
      value.on('move', update)
      update()
    },
    dispose() {
      instance?.off('move', update)
      instance = undefined
      lib.removeProtocol(protocol)
    },
  }
}
