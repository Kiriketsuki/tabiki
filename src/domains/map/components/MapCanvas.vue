<script setup lang="ts">
import { logger } from '@/shared/logger'
import { measure } from '@/shared/measure' // @measure
import { recordTime } from '@/shared/report-log'
import 'maplibre-gl/dist/maplibre-gl.css'

import { onMounted, onUnmounted, ref, useId, watch } from 'vue'
import type { Map as MapLibreMap } from 'maplibre-gl'
import {
  useMapCoreStore,
  type MapCorner,
  type MapViewportState,
} from '@/domains/map/stores/use-map-core'
import { onlineStyle } from '@/domains/map/services/atlas'
import { mapSigns } from '@/domains/map/services/map-signs'
import { followTheme } from '@/domains/map/services/map-theme'
import { restoreMap, type SavedMap } from '@/domains/map/services/saved-map'
import { loadMapFont, savedStyle } from '@/domains/map/services/saved-style'
import { watchMemory } from '@/domains/map/utils/drawing-memory'
import { PaperButton } from '@/shared/ui/paper'

const descriptionId = useId()
const props = withDefaults(
  defineProps<{
    tripKey?: string | null
    savedMap?: SavedMap | null
    fitCoordinates?: readonly [number, number][]
    ariaLabel?: string
    description?: string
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
let resizeFrame = 0
let local: ReturnType<typeof savedStyle> | undefined
let generation = 0
const showingPaper = ref(false)
/** The phone took the map away, and no new map is there yet. */
const isTaken = ref(false)
let lastPlace: MapViewportState | null = null
let stopTheme: (() => void) | undefined

function releaseMap() {
  cancelAnimationFrame(resizeFrame)
  generation++
  showingPaper.value = false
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
  const ready = measure?.('map.ready') // @measure
  const started = performance.now()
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
    await Promise.all([
      loadMapFont(),
      !saved && !paper && ensurePmtilesProtocol(maplibre),
    ])
    if (mount !== generation || !containerRef.value) return
    if (saved) local = savedStyle(maplibre, saved)
    showingPaper.value = paper
    emit('paper', paper)

    const start = viewport ?? mapCore.getSavedViewport(props.tripKey ?? null)
    // A map that did not start leaves its empty parts here.
    containerRef.value.replaceChildren()
    mapInstance = new maplibre.Map({
      container: containerRef.value,
      // One observer handles the size and the sheet together, after a drag.
      trackResize: typeof ResizeObserver === 'undefined',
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
          : undefined),
      center: start?.center ?? mapCore.defaults.center,
      zoom: start?.zoom ?? mapCore.defaults.zoom,
      bearing: start?.bearing ?? 0,
      pitch: start?.pitch ?? 0,
      attributionControl: paper ? false : { compact: false },
    })

    showTripAtOnce(mapInstance, start !== null)

    keepMemory(mapInstance)

    if (!paper && !saved) {
      mapInstance.setStyle(mapCore.styleUrl, {
        transformStyle: (_, style) => onlineStyle(style),
      })
    }

    // Before the first tile shows, so that a dark map never starts light.
    stopTheme = followTheme(mapInstance, mapSigns(mapInstance))

    mapInstance.on('load', () => {
      if (mount !== generation || !mapInstance) return
      isTaken.value = false
      local?.bind(mapInstance)
      mapCore.attachMap(mapInstance)
      mapCore.setBottomInset(props.bottomInsetPx)
      emit('ready', mapInstance)
      recordTime('map', performance.now() - started)
      ready?.() // @measure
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

function rememberPlace(): void {
  isTaken.value = true
  lastPlace = mapCore.captureViewport() ?? lastPlace
}

const keepMemory = watchMemory(
  () => {
    rememberPlace()
    loadAgain()
  },
  () => {
    rememberPlace()
    releaseMap()
    mapCore.setError(MAP_FAILED)
  },
)

function loadAgain(): void {
  const isPaper = showingPaper.value
  releaseMap()
  void mountMap(isPaper, lastPlace)
}

onMounted(() => {
  mapCore.startConnectivity()
  void mountMap()

  if (containerRef.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (!mapInstance) return
      // The sheet also measures this frame. Let its new height arrive first.
      // If the height stays the same, the map still needs the new size.
      cancelAnimationFrame(resizeFrame)
      resizeFrame = requestAnimationFrame(() => {
        mapCore.setBottomInset(props.bottomInsetPx, mapInstance)
      })
    })
    resizeObserver.observe(containerRef.value)
  }
})

watch([() => props.tripKey, () => props.savedMap?.cache], () => {
  isTaken.value = false
  lastPlace = null
  releaseMap()
  void mountMap()
})

// Keep the loaded streets on screen through short outages. A paper map has
// no streets to recover, so retry only that map when the signal returns.
watch(
  () => mapCore.isOnline,
  (online) => {
    if (!online || !showingPaper.value) return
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
  (insetPx) => mapCore.setBottomInset(insetPx, mapInstance),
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
      :data-paper="showingPaper || undefined"
      role="group"
      :aria-label="ariaLabel"
      :aria-describedby="description ? descriptionId : undefined"
    />
    <span v-if="description" :id="descriptionId" hidden>{{ description }}</span>

    <p v-if="mapCore.booting" class="map-message map-message--whole">
      Loading the map…
    </p>
    <div
      v-else-if="mapCore.error && isTaken"
      class="map-message map-message--whole map-message--taken"
      :style="{ bottom: `${bottomInsetPx}px` }"
      role="alert"
    >
      <p>The phone closed the map to free memory.</p>
      <PaperButton @click="loadAgain">Load the map again</PaperButton>
    </div>
    <p
      v-else-if="mapCore.error && !tripKey"
      class="map-message map-message--problem"
      role="status"
      aria-live="polite"
    >
      {{ mapCore.error }}
    </p>
  </div>
</template>

<style scoped>
.map-message {
  position: absolute;
  background: var(--paper-panel);
  color: var(--paper-ink);
  font: var(--paper-text);
  pointer-events: none;
}

.map-message--whole {
  inset: 0;
  display: grid;
  place-items: center;
}

.map-message--taken {
  align-content: center;
  gap: var(--paper-gap);
  padding: var(--paper-margin);
  text-align: center;
}

.map-message--taken > button {
  pointer-events: auto;
}

.map-message--problem {
  inset-block-start: 0;
  inset-inline: 0;
  padding: var(--paper-gap) var(--paper-margin);
  background: var(--paper-bg);
  color: var(--paper-pen);
}

[data-paper] {
  background-color: var(--paper-bg);
}

[data-map-canvas] :deep(.maplibregl-ctrl-attrib) {
  background: var(--paper-bg);
  color: var(--paper-ink);
  font: var(--paper-small);
}

[data-map-canvas] :deep(.maplibregl-ctrl-attrib a) {
  display: inline-block;
  max-width: 100%;
  overflow-wrap: anywhere;
  color: inherit;
  text-decoration: underline;
}
</style>
