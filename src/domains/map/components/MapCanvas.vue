<script setup lang="ts">
import { logger } from '@/shared/logger'
import 'maplibre-gl/dist/maplibre-gl.css'

import { onMounted, onUnmounted, ref, watch } from 'vue'
import type { Map as MapLibreMap } from 'maplibre-gl'
import {
  useMapCoreStore,
  type MapCorner,
  type MapViewportState,
} from '@/domains/map/stores/use-map-core'
import { followTheme } from '@/domains/map/services/map-theme'
import { restoreMap, type SavedMap } from '@/domains/map/services/saved-map'
import { loadMapFont, savedStyle } from '@/domains/map/services/saved-style'
import { onMemoryGone } from '@/domains/map/utils/drawing-memory'

const props = withDefaults(
  defineProps<{
    tripKey?: string | null
    savedMap?: SavedMap | null
    fitCoordinates?: readonly [number, number][]
    ariaLabel?: string
    /** Height of the panel that covers the bottom of the map. */
    bottomInsetPx?: number
    /** The part that the trip banner covers, from the top left. */
    coveredCorner?: MapCorner | null
  }>(),
  {
    tripKey: null,
    savedMap: undefined,
    fitCoordinates: () => [],
    ariaLabel: 'Map of the trip',
    bottomInsetPx: 0,
    coveredCorner: null,
  },
)

const emit = defineEmits<{
  ready: [map: MapLibreMap]
  error: [message: string]
  paper: [visible: boolean]
}>()

const PMTILES_PROTOCOL_KEY = '__trkip_pmtiles_protocol__'

const containerRef = ref<HTMLElement | null>(null)
const mapCore = useMapCoreStore()

let mapInstance: MapLibreMap | null = null
let resizeObserver: ResizeObserver | null = null
let local: ReturnType<typeof savedStyle> | undefined
let generation = 0
let showingPaper = false
/** The phone took the map away, and no new map is there yet. */
const isTaken = ref(false)
let lastPlace: MapViewportState | null = null
let stopTheme: (() => void) | undefined

function releaseMap() {
  generation++
  showingPaper = false
  showsTrip = false
  mapCore.detachMap()
  stopTheme?.()
  stopTheme = undefined
  mapInstance?.remove()
  mapInstance = null
  local?.dispose()
  local = undefined
}

const MAP_FAILED = 'Tabiki could not draw the map. Reload the page.'

async function ensurePmtilesProtocol(
  maplibre: typeof import('maplibre-gl'),
): Promise<void> {
  const protocolState = globalThis as Record<string, unknown>
  if (protocolState[PMTILES_PROTOCOL_KEY] === true) return

  const { Protocol } = await import('pmtiles')
  const protocol = new Protocol()
  maplibre.addProtocol('pmtiles', protocol.tile)
  protocolState[PMTILES_PROTOCOL_KEY] = true
}

/** False until the map shows the trip. A flight makes sense only after that. */
let showsTrip = false

function fitToStops(): void {
  const isShown = mapCore.fitToCoordinates(
    props.fitCoordinates,
    { coveredCorner: props.coveredCorner, atOnce: !showsTrip },
    mapInstance,
  )
  showsTrip ||= isShown
}

/**
 * Call this right after the map exists. The style loads later, so the map then
 * asks for no tile of its start position on the other side of the world.
 */
function showTripAtOnce(map: MapLibreMap, hasViewport: boolean): void {
  mapCore.setBottomInset(props.bottomInsetPx, map)
  if (hasViewport) showsTrip = true
  else fitToStops()
}

async function mountMap(
  forcePaper = false,
  viewport: MapViewportState | null = null,
): Promise<void> {
  if (!containerRef.value || mapInstance) return

  mapCore.setActiveTripKey(props.tripKey ?? null)
  mapCore.setBooting(true)
  mapCore.setError(null)

  if (import.meta.env.MODE === 'test') {
    mapCore.setBooting(false)
    return
  }

  const mount = ++generation
  try {
    const [maplibre, saved] = await Promise.all([
      import('maplibre-gl'),
      props.savedMap !== undefined
        ? props.savedMap
        : props.tripKey
          ? restoreMap(props.tripKey)
          : null,
    ])
    const paper = !saved && (forcePaper || !mapCore.isOnline)
    if (saved || paper) await loadMapFont()
    else await ensurePmtilesProtocol(maplibre)
    if (mount !== generation || !containerRef.value) return
    if (saved) local = savedStyle(maplibre, saved)
    showingPaper = paper
    emit('paper', paper)

    const start = viewport ?? mapCore.getSavedViewport(props.tripKey ?? null)
    // A map that did not start leaves its empty parts here.
    containerRef.value.replaceChildren()
    mapInstance = new maplibre.Map({
      container: containerRef.value,
      style:
        local?.style ??
        (paper
          ? {
              version: 8,
              sources: {},
              layers: [
                {
                  id: 'paper',
                  type: 'background',
                  paint: { 'background-opacity': 0 },
                },
              ],
            }
          : mapCore.styleUrl),
      center: start?.center ?? mapCore.defaults.center,
      zoom: start?.zoom ?? mapCore.defaults.zoom,
      bearing: start?.bearing ?? 0,
      pitch: start?.pitch ?? 0,
      attributionControl: paper ? false : { compact: false },
    })

    showTripAtOnce(mapInstance, start !== null)

    onMemoryGone(mapInstance, () => {
      if (mount !== generation) return
      isTaken.value = true
      lastPlace = mapCore.captureViewport() ?? viewport
      loadAgain()
    })

    // Before the first tile shows, so that a dark map never starts light.
    stopTheme = followTheme(mapInstance)

    mapInstance.on('load', () => {
      if (mount !== generation || !mapInstance) return
      isTaken.value = false
      local?.bind(mapInstance)
      mapCore.attachMap(mapInstance)
      mapCore.setBottomInset(props.bottomInsetPx)
      emit('ready', mapInstance)
    })

    mapInstance.on('moveend', mapCore.handleMoveEnd)

    mapInstance.on('error', (event) => {
      if (mount !== generation) return
      if (
        !saved &&
        !paper &&
        props.tripKey &&
        !mapCore.ready &&
        !('tile' in event)
      ) {
        // A missing sprite still leaves a usable style. Only fall back when
        // the style itself or a source description failed to load.
        const style = mapInstance?.getStyle()
        const source =
          'sourceId' in event && typeof event.sourceId === 'string'
            ? style?.sources[event.sourceId]
            : undefined
        if (!style || (source && 'url' in source)) {
          queueMicrotask(() => {
            if (mount !== generation) return
            releaseMap()
            void mountMap(true, viewport)
          })
          return
        }
      }
      mapCore.setError(MAP_FAILED)
      emit('error', MAP_FAILED)
    })
  } catch (reason) {
    if (mount !== generation) return
    releaseMap()
    mapCore.setBooting(false)
    logger.error('[map] The map did not start', reason)
    mapCore.setError(MAP_FAILED)
    emit('error', MAP_FAILED)
  } finally {
    if (mount === generation) mapCore.setBooting(false)
  }
}

function loadAgain(): void {
  const isPaper = showingPaper
  releaseMap()
  void mountMap(isPaper, lastPlace)
}

onMounted(() => {
  mapCore.startConnectivity()
  void mountMap()

  if (containerRef.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      mapInstance?.resize()
      mapCore.setBottomInset(props.bottomInsetPx)
    })
    resizeObserver.observe(containerRef.value)
  }
})

watch([() => props.tripKey, () => props.savedMap?.cache], () => {
  releaseMap()
  void mountMap()
})

// Keep the loaded streets on screen through short outages. A paper map has
// no streets to recover, so retry only that map when the signal returns.
watch(
  () => mapCore.isOnline,
  (online) => {
    if (!online || !showingPaper) return
    const viewport = mapCore.captureViewport()
    releaseMap()
    void mountMap(false, viewport)
  },
)

watch(
  () => JSON.stringify(props.fitCoordinates),
  () => {
    if (!mapCore.hasSavedViewport(props.tripKey ?? null)) {
      fitToStops()
    }
  },
)

watch(
  () => props.bottomInsetPx,
  (insetPx) => mapCore.setBottomInset(insetPx),
)

onUnmounted(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
  mapCore.stopConnectivity()
  releaseMap()
})
</script>

<template>
  <div class="relative h-full min-h-0 overflow-hidden">
    <div
      ref="containerRef"
      class="absolute inset-0 h-full w-full"
      data-map-canvas="true"
      role="group"
      :aria-label="ariaLabel"
    />

    <div
      v-if="mapCore.booting"
      class="pointer-events-none absolute inset-0 flex items-center justify-center bg-[color:var(--color-surface)] text-sm font-medium text-[color:var(--color-ink)]"
      style="font-family: var(--font-body)"
    >
      Loading the map…
    </div>

    <div
      v-else-if="mapCore.error && isTaken"
      class="taken"
      :style="{ bottom: `${bottomInsetPx}px` }"
      role="alert"
    >
      <p>The phone closed the map to free memory.</p>
      <button type="button" @click="loadAgain">Load the map again</button>
    </div>

    <div
      v-else-if="mapCore.error && !tripKey"
      class="absolute left-4 top-4 max-w-sm border px-4 py-3 text-sm shadow-[var(--shadow-md)]"
      style="
        border-radius: var(--radius-card);
        border-color: var(--color-accent-danger);
        background-color: var(--color-surface);
        color: var(--color-accent-danger);
        font-family: var(--font-body);
      "
      role="status"
      aria-live="polite"
    >
      {{ mapCore.error }}
    </div>
  </div>
</template>

<style scoped>
.taken {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: var(--space-4);
  color: var(--color-ink);
  font-family: var(--font-body);
  text-align: center;
  pointer-events: none;
}

.taken button {
  min-height: 44px;
  padding-inline: var(--space-4);
  border: 1px solid currentColor;
  border-radius: var(--radius-card);
  background: var(--color-surface);
  pointer-events: auto;
}

[data-map-canvas] :deep(.maplibregl-ctrl-attrib) {
  background: var(--color-surface);
  color: var(--color-ink);
  font: var(--text-xs) / 16px var(--font-body);
}

[data-map-canvas] :deep(.maplibregl-ctrl-attrib a) {
  display: inline-block;
  color: inherit;
  text-decoration: underline;
}
</style>
