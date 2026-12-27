<script setup lang="ts">
import 'maplibre-gl/dist/maplibre-gl.css'

import { onMounted, onUnmounted, ref, watch } from 'vue'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useMapCoreStore } from '@/domains/map/stores/use-map-core'

const props = withDefaults(
  defineProps<{
    tripKey?: string | null
    fitCoordinates?: readonly [number, number][]
    ariaLabel?: string
    /** Height of the panel that covers the bottom of the map. */
    bottomInsetPx?: number
    /** Height of the banner that covers the top of the map. */
    topInsetPx?: number
  }>(),
  {
    tripKey: null,
    fitCoordinates: () => [],
    ariaLabel: 'Trip planning map',
    bottomInsetPx: 0,
    topInsetPx: 0,
  },
)

const emit = defineEmits<{
  ready: [map: MapLibreMap]
  error: [message: string]
}>()

const PMTILES_PROTOCOL_KEY = '__trkip_pmtiles_protocol__'

const containerRef = ref<HTMLElement | null>(null)
const mapCore = useMapCoreStore()

let mapInstance: MapLibreMap | null = null
let resizeObserver: ResizeObserver | null = null

function normalizeMessage(reason: unknown): string {
  if (reason instanceof Error) return reason.message
  return 'Failed to initialize the map renderer.'
}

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

function applyInsets(): void {
  mapCore.setInsets({ top: props.topInsetPx, bottom: props.bottomInsetPx })
}

function maybeFitMap(): void {
  if (!mapInstance) return
  if (mapCore.restoreViewport(props.tripKey ?? null)) return
  mapCore.fitToCoordinates(props.fitCoordinates)
}

async function mountMap(): Promise<void> {
  if (!containerRef.value || mapInstance) return

  mapCore.setActiveTripKey(props.tripKey ?? null)
  mapCore.setBooting(true)
  mapCore.setError(null)

  if (import.meta.env.MODE === 'test') {
    mapCore.setBooting(false)
    return
  }

  try {
    const maplibre = await import('maplibre-gl')
    await ensurePmtilesProtocol(maplibre)

    mapInstance = new maplibre.Map({
      container: containerRef.value,
      style: mapCore.styleUrl,
      center: mapCore.defaults.center,
      zoom: mapCore.defaults.zoom,
      attributionControl: false,
    })

    mapInstance.on('load', () => {
      if (!mapInstance) return
      mapCore.attachMap(mapInstance)
      applyInsets()
      maybeFitMap()
      emit('ready', mapInstance)
    })

    mapInstance.on('moveend', mapCore.handleMoveEnd)

    mapInstance.on('error', (event) => {
      const message = normalizeMessage(event.error)
      mapCore.setError(message)
      emit('error', message)
    })
  } catch (reason) {
    const message = normalizeMessage(reason)
    mapCore.setError(message)
    emit('error', message)
  } finally {
    mapCore.setBooting(false)
  }
}

onMounted(() => {
  mapCore.startConnectivity()
  void mountMap()

  if (containerRef.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      mapInstance?.resize()
      applyInsets()
    })
    resizeObserver.observe(containerRef.value)
  }
})

watch(
  () => props.tripKey,
  (tripKey) => {
    mapCore.setActiveTripKey(tripKey ?? null)
    maybeFitMap()
  },
)

watch(
  () => JSON.stringify(props.fitCoordinates),
  () => {
    if (!mapCore.hasSavedViewport(props.tripKey ?? null)) {
      mapCore.fitToCoordinates(props.fitCoordinates)
    }
  },
)

watch(() => [props.bottomInsetPx, props.topInsetPx], applyInsets)

onUnmounted(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
  mapCore.stopConnectivity()
  mapCore.detachMap()
  mapInstance?.remove()
  mapInstance = null
})
</script>

<template>
  <div class="relative h-full min-h-0 overflow-hidden">
    <div
      ref="containerRef"
      class="absolute inset-0 h-full w-full"
      data-map-canvas="true"
      :aria-label="ariaLabel"
    />

    <div
      v-if="mapCore.booting"
      class="pointer-events-none absolute inset-0 flex items-center justify-center bg-[color:var(--color-surface)] text-sm font-medium text-[color:var(--color-ink)]"
      style="font-family: var(--font-body)"
    >
      Loading map surface…
    </div>

    <div
      v-else-if="mapCore.error"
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
