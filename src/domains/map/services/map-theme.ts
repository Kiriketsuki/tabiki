import type { Map as MapLibreMap, LayerSpecification } from 'maplibre-gl'
import { drawable } from '@/domains/map/utils/drawing-memory'
import { ROUTE_LAYER_IDS } from '@/domains/map/utils/layer-ids'

import { DARK_MAP } from '@/styles/map-inks'
export { DARK_MAP }

type Paint = Record<string, unknown>

const routeLayers = new Set<string>(Object.values(ROUTE_LAYER_IDS))

function fill(id: string, source: string): string {
  if (source === 'water') return DARK_MAP.water
  if (source === 'building' || source === 'aeroway') return DARK_MAP.building
  if (source === 'park' || /park|wood/.test(id)) return DARK_MAP.park
  return DARK_MAP.paper
}

function line(id: string, source: string): string {
  if (routeLayers.has(id))
    return id.includes('-active-') ? DARK_MAP.route : DARK_MAP.routeOff
  if (source === 'waterway') return DARK_MAP.water
  if (source === 'aeroway') return DARK_MAP.building
  if (source === 'boundary' || id.includes('railway')) return DARK_MAP.boundary
  if (/casing|pier|dashline/.test(id)) return DARK_MAP.paper
  if (/path|minor|subtle/.test(id)) return DARK_MAP.roadSmall
  return DARK_MAP.road
}

function darkPaint(layer: LayerSpecification): Paint {
  const ink = (layer.metadata as { night?: Paint } | undefined)?.night
  if (ink) return ink
  const id = layer.id
  const source = 'source-layer' in layer ? (layer['source-layer'] ?? '') : ''
  if (layer.type === 'background') return { 'background-color': DARK_MAP.paper }
  if (layer.type === 'fill')
    return source === 'building'
      ? {
          'fill-color': DARK_MAP.building,
          'fill-outline-color': DARK_MAP.roadSmall,
        }
      : { 'fill-color': fill(id, source) }
  if (layer.type === 'line')
    // A line of our own, other than a route, keeps its colour.
    return source || routeLayers.has(id)
      ? { 'line-color': line(id, source) }
      : {}
  // A road shield is a light picture, so its dark text stays. Our pins and
  // places have their own colours, apart from the name under a saved pin.
  if (layer.type !== 'symbol' || id.includes('shield')) return {}
  if (!source && !id.endsWith('-name')) return {}
  return {
    'text-color': source.startsWith('water')
      ? DARK_MAP.labelWater
      : source === 'transportation_name'
        ? DARK_MAP.labelDim
        : DARK_MAP.label,
    'text-halo-color': DARK_MAP.paper,
  }
}

/**
 * Keeps the colours of an open map in step with the theme. It repaints the
 * layers in place, so the place, the zoom, the pins and the routes stay.
 */
export function followTheme(
  map: MapLibreMap,
  repaintSigns?: (dark: boolean) => void,
): () => void {
  const lightPaint = new Map<string, unknown>()

  function set(layer: string, name: string, value: unknown) {
    map.setPaintProperty(layer, name, value)
  }

  function apply() {
    // Without its drawing memory a map has no signs. Its return calls this again.
    if (!drawable(map)) return
    const dark = document.documentElement.dataset.theme === 'dark'
    repaintSigns?.(dark)
    if (!dark && lightPaint.size === 0) return
    for (const layer of map.getStyle()?.layers ?? []) {
      for (const [name, value] of Object.entries(darkPaint(layer))) {
        const key = `${layer.id}\n${name}`
        if (dark && !lightPaint.has(key)) {
          lightPaint.set(key, map.getPaintProperty(layer.id, name))
          // A repaint takes 300 ms by default, and a dark map would start light.
          set(layer.id, `${name}-transition`, { duration: 0 })
          set(layer.id, name, value)
        } else if (!dark && lightPaint.has(key)) {
          const original = lightPaint.get(key)
          lightPaint.delete(key)
          set(layer.id, name, original)
        }
      }
    }
  }

  const observer = new MutationObserver(apply)
  observer.observe(document.documentElement, {
    attributeFilter: ['data-theme'],
  })
  map.on('styledata', apply)
  apply()

  return () => {
    observer.disconnect()
    map.off('styledata', apply)
  }
}
