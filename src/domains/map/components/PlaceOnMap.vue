<script setup lang="ts">
import { cannotDrawMaps, checkDrawing } from '@/domains/map/utils/can-draw'
import MapCredits from './MapCredits.vue'
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { DialogTitle } from '@headlessui/vue'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { hasStreetsAt } from '@/domains/map/saved-tiles'
import { restoreMap, type SavedMap } from '@/domains/map/services/saved-map'
import type { PlaceMapSource } from '@/domains/map/services/place-map'
import { useMapCoreStore } from '@/domains/map/stores/use-map-core'
import { watchMemory } from '@/domains/map/utils/drawing-memory'
import { comeCloser, isNear } from '@/domains/map/utils/come-closer'
import { logger } from '@/shared/logger'
import type { Point } from '@/shared/point'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton, PaperMessage } from '@/shared/ui/paper'

const props = defineProps<{
  /** The name of the destination. It can be empty. */
  name: string
  slug: string
  start?: Point
  around: readonly Point[]
}>()
const emit = defineEmits<{ take: [place: Point]; back: [] }>()

const mapCore = useMapCoreStore()
const canvas = ref<HTMLElement>()
const map = shallowRef<MapLibreMap>()
const state = ref<'loading' | 'ready' | 'none'>('loading')
const saved = shallowRef<SavedMap | null>(null)
const isOutside = ref(false)
const isFar = ref(false)
let drawing: AbortController | undefined
let lastPlace: Point | undefined

const title = computed(() =>
  props.name.trim()
    ? `Where is ${props.name.trim()}?`
    : 'Where is this destination?',
)

function centre(): Point | undefined {
  if (!map.value) return undefined
  const { lat, lng } = map.value.getCenter().wrap()
  return { lat, lng }
}

function look(): void {
  const place = centre()
  lastPlace = place ?? lastPlace
  isFar.value = map.value !== undefined && !isNear(map.value)
  isOutside.value =
    saved.value !== null &&
    place !== undefined &&
    !hasStreetsAt(saved.value, place, map.value!.getZoom())
}

const keepMemory = watchMemory(
  () => void draw(),
  () => {
    drawing?.abort()
    state.value = 'none'
  },
)

async function open(source: PlaceMapSource): Promise<boolean> {
  drawing?.abort()
  map.value = undefined
  const { signal } = (drawing = new AbortController())
  try {
    const { openPlaceMap } = await import('@/domains/map/services/place-map')
    if (signal.aborted || !canvas.value) return true
    const opened = await openPlaceMap(canvas.value, {
      source,
      // A new drawing goes on at the place that the person found before.
      start: lastPlace ?? props.start,
      around: props.around,
      signal,
      watchMemory: keepMemory,
    })
    map.value = opened
    opened.on('moveend', look)
    opened.on('click', ({ lngLat }) => {
      if (!isNear(opened)) comeCloser(opened, lngLat)
    })
    look()
    state.value = 'ready'
    return true
  } catch (error) {
    if (signal.aborted) return true
    logger.error('[map] the map for a place did not open', error)
    drawing.abort()
    return false
  }
}

/** The online map has the whole world, and the saved one works without a signal. */
async function draw(): Promise<void> {
  if (!checkDrawing()) {
    state.value = 'none'
    return
  }
  state.value = 'loading'
  saved.value = null
  const { styleUrl } = mapCore
  if (navigator.onLine && (await open({ kind: 'online', styleUrl }))) return
  saved.value = await restoreMap(props.slug)
  const isOpen =
    saved.value !== null && (await open({ kind: 'saved', map: saved.value }))
  if (!isOpen) state.value = 'none'
}

function take(): void {
  const place = centre()
  if (place) emit('take', place)
}

let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(() => map.value?.resize())
  observer.observe(canvas.value!)
  void draw()
})
onUnmounted(() => {
  observer?.disconnect()
  drawing?.abort()
})
</script>

<template>
  <section class="place-map">
    <div class="place-map__body">
      <div class="place-map__intro">
        <DialogTitle as="h2" class="place-map__title">
          <bdi>{{ title }}</bdi>
        </DialogTitle>
        <p v-if="state !== 'none'">
          {{
            isFar
              ? 'Tap the map to come closer.'
              : 'Move the map until the cross is on the place.'
          }}
        </p>
      </div>
      <div v-show="state !== 'none'" class="place-map__frame">
        <div
          ref="canvas"
          class="place-map__canvas"
          role="group"
          aria-label="Map. The arrow keys move it."
        />
        <svg
          class="place-map__cross"
          viewBox="-28 -28 56 56"
          aria-hidden="true"
        >
          <path d="M0-26V-6M0 6V26M-26 0H-6M6 0H26" />
          <circle r="2.5" />
        </svg>
        <div class="place-map__zoom">
          <PaperButton
            aria-label="Zoom in"
            :disabled="!map"
            @click="map?.zoomIn()"
          >
            <FieldIcon name="add" />
          </PaperButton>
          <PaperButton
            aria-label="Zoom out"
            :disabled="!map"
            @click="map?.zoomOut()"
          >
            <FieldIcon name="minus" />
          </PaperButton>
        </div>
        <p v-if="state === 'loading'" class="place-map__wait" role="status">
          Loading the map…
        </p>
      </div>
      <div v-if="state !== 'none'" class="place-map__note" role="status">
        <small v-if="isOutside">
          No signal. This place is outside your saved map.
        </small>
        <MapCredits v-else />
      </div>
      <PaperMessage v-else kind="alert">
        {{
          cannotDrawMaps
            ? 'This phone cannot draw the map. Copy the two numbers from a map app.'
            : 'The map did not open. Save the map of the trip for use without a signal, or copy the two numbers from a map app.'
        }}
      </PaperMessage>
      <div class="place-map__actions">
        <PaperButton
          v-if="state !== 'none'"
          kind="primary"
          :disabled="!map"
          @click="take"
        >
          Take the middle of the map
        </PaperButton>
        <PaperButton class="place-map__back" @click="emit('back')">
          Back
        </PaperButton>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* The shape of the window decides how the parts stand. */
.place-map {
  container-type: size;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.place-map__body {
  display: grid;
  grid-template-rows: auto minmax(calc(3 * var(--paper-hit)), 1fr) auto auto;
  gap: var(--paper-gap);
  min-height: 100%;
  padding-block: var(--paper-gap);
}

.place-map__title {
  font: var(--paper-title);
  overflow-wrap: anywhere;
}

.place-map__frame {
  position: relative;
  border: var(--paper-frame);
  overflow: hidden;
}

.place-map__canvas,
.place-map__wait {
  position: absolute;
  inset: 0;
}

.place-map__wait {
  display: grid;
  place-items: center;
}

.place-map__cross {
  position: absolute;
  inset: 0;
  width: calc(var(--paper-hit) + var(--paper-gap));
  margin: auto;
  fill: var(--paper-pen);
  stroke: var(--paper-pen);
  stroke-width: 3;
  pointer-events: none;
}

.place-map__zoom {
  position: absolute;
  inset-block-start: var(--paper-gap);
  inset-inline-end: var(--paper-gap);
  display: grid;
  gap: var(--paper-unit);
}

.place-map__zoom > * {
  background: var(--paper-bg);
}

.place-map__note {
  color: var(--paper-quiet);
}

.place-map__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--paper-gap);
}

.place-map__actions > * {
  flex: 1 1 calc(var(--paper-hit) * 2);
}

.place-map__actions > [data-kind='primary'] {
  flex-basis: calc(var(--paper-hit) * 5);
}

/* On a phone held sideways, the words and the buttons stand beside the map. */
@container (min-aspect-ratio: 5 / 4) {
  .place-map__body {
    grid-template: auto 1fr auto / minmax(0, 2fr) minmax(0, 3fr);
    height: 100%;
  }

  .place-map__title {
    font: var(--paper-text);
    font-weight: 700;
  }

  .place-map__frame {
    grid-area: 1 / 2 / 3 / 3;
  }

  .place-map__note {
    grid-area: 3 / 2;
  }

  .place-map__actions {
    grid-area: 2 / 1 / 4 / 2;
    align-content: end;
  }
}
</style>
