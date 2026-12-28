import { createApp, defineComponent, h, shallowRef } from 'vue'
import { createPinia } from 'pinia'
import type { Map as MapLibreMap } from 'maplibre-gl'
import MapCanvas from '@/domains/map/components/MapCanvas.vue'
import { useMarkerLayer } from '@/domains/map/composables/use-marker-layer'
import { useRouteLayer } from '@/domains/map/composables/use-route-layer'
import { saveMap } from '@/domains/map/services/saved-map'
import { selectArea } from '@/domains/map/services/saved-area'

const airport = { lat: 38.7742, lng: -9.1342, name: 'Lisbon Airport' }
const rossio = { lat: 38.7139, lng: -9.1394 }
const pins = [
  airport,
  rossio,
  { lat: 41.1579, lng: -8.6291 },
  { lat: 1.3644, lng: 103.9915 },
]
const trip = 'sample'

export async function seed(encoded: string) {
  const area = selectArea([], pins)
  const body = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
  Object.defineProperty(navigator.storage, 'persisted', {
    value: () => Promise.resolve(true),
  })
  await saveMap(trip, area, {
    request: (url, options) => {
      if (url.endsWith('/planet'))
        return Promise.resolve(
          new Response(
            JSON.stringify({
              tiles: [url + '/20261220_080001_pt/{z}/{x}/{y}.pbf'],
            }),
          ),
        )
      return Promise.resolve(
        new Response(options.method === 'HEAD' ? null : body, {
          headers: { 'Content-Length': String(body.length) },
        }),
      )
    },
  })
  return area.overviewZoom
}

let instance: MapLibreMap
export function start() {
  const component = defineComponent({
    setup() {
      const map = shallowRef<MapLibreMap | null>(null)
      useMarkerLayer({
        map,
        days: [],
        items: [
          {
            id: 'arrival',
            name: 'Arrival',
            type: 'transport',
            day_id: 'first',
            sort_order: 0,
            location: airport,
          },
        ],
      })
      useRouteLayer({ map, routes: [], items: [], days: [] })
      return () =>
        h(MapCanvas, {
          tripKey: trip,
          fitCoordinates: [
            [rossio.lng, rossio.lat],
            [airport.lng, airport.lat],
          ],
          bottomInsetPx: 120,
          onReady: (value: MapLibreMap) => {
            instance = value
            map.value = value
          },
        })
    },
  })
  createApp(component).use(createPinia()).mount('#app')
}
export function ready() {
  return !!instance && !instance.isMoving()
}
export function stopsInView() {
  return (
    [rossio, airport].every(({ lng, lat }) => {
      const { x, y } = instance.project([lng, lat])
      return x > 0 && x < 390 && y > 0 && y < 680
    }) && instance.getPadding().bottom === 120
  )
}
export function theme(value: 'light' | 'dark') {
  document.documentElement.setAttribute('data-theme', value)
}
/** The route lies above all shapes of the printed map and below all its names. */
export function routeIsBelowNames() {
  const { layers } = instance.getStyle()
  const first = layers.findIndex(({ id }) => id.startsWith('trkip-route'))
  const printed = layers.map((layer) => 'source-layer' in layer && layer.type)
  return (
    first > 0 &&
    printed.slice(0, first).every((type) => type !== 'symbol') &&
    printed.slice(first).every((type) => !type || type === 'symbol')
  )
}
export function paint(layer: string, name: string): unknown {
  return instance.getPaintProperty(layer, name)
}
export async function view(lng: number, lat: number, zoom: number) {
  instance.jumpTo({ center: [lng, lat], zoom })
  await instance.once('idle')
  const features = instance.queryRenderedFeatures()
  return {
    names: features
      .filter((f) => f.layer.type === 'symbol')
      .map((f) => String(f.properties.name ?? f.properties.locationName ?? '')),
    overview: instance.getLayoutProperty('overview-roads', 'visibility'),
    zoom: instance.getStyle().sources.overview,
    fonts: [...document.fonts]
      .filter((face) => face.status === 'loaded')
      .map((face) => face.family.replaceAll('"', '')),
    roads: features.some((f) => f.layer.id === 'overview-roads'),
  }
}
