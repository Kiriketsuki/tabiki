import type {
  LayerSpecification,
  SourceSpecification,
  StyleSpecification,
} from 'maplibre-gl'
import { atlasLayers, land } from '@/domains/map/services/atlas'
import { DARK_MAP } from '@/styles/map-inks'

interface StyleOptions {
  readonly source: SourceSpecification
  /** Longitude and latitude of the next stop. Map names keep away from it. */
  readonly next: readonly [number, number]
  readonly night: boolean
}

export const PIN_SPACE_IMAGE = 'pin-space'

/** The same road map as on the Plan page. Only the pins are of this screen. */
export function smallMapStyle(options: StyleOptions): StyleSpecification {
  const { source, next, night } = options
  const layers = [land, ...atlasLayers('tiles')]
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
    layers: [...(night ? layers.map(atNight) : layers), pinSpace],
  }
}

/** This picture never changes its edition, so it starts with the right inks. */
function atNight(layer: LayerSpecification): LayerSpecification {
  const inks =
    layer.type === 'background'
      ? { 'background-color': DARK_MAP.paper }
      : (layer.metadata as { night?: object } | undefined)?.night
  return { ...layer, paint: { ...layer.paint, ...inks } } as LayerSpecification
}

/** An empty picture. The page draws the ring itself, above the map. */
const pinSpace: LayerSpecification = {
  id: 'pin-space',
  type: 'symbol',
  source: 'pin',
  layout: { 'icon-image': PIN_SPACE_IMAGE, 'icon-allow-overlap': true },
}
