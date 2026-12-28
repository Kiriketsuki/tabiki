<script setup lang="ts">
import {
  onBeforeUnmount,
  onMounted,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { mapScale, type MapScale } from '../utils/map-scale'
import CompassRosette from './CompassRosette.vue'

const props = defineProps<{ map: MapLibreMap | null }>()
const emit = defineEmits<{ height: [px: number] }>()

const margin = useTemplateRef<HTMLElement>('margin')
const credits = useTemplateRef<HTMLElement>('credits')
/** The line on the saved map stands here, below the scale and the credits. */
const note = useTemplateRef<HTMLElement>('note')
defineExpose({ note })
const scale = shallowRef<MapScale | null>(null)

const shown = shallowRef<MapLibreMap | null>(null)

function readScale(): void {
  const { value: map } = shown
  scale.value = map?.getZoom
    ? mapScale(map.getZoom(), map.getCenter().lat)
    : null
}

function release(): void {
  shown.value?.off('move', readScale)
  shown.value = null
  scale.value = null
}

// The credits come from the map itself, with its links. They stand beside the
// frame, so they cover no road.
watch(
  [() => props.map, credits],
  ([next, space]) => {
    release()
    if (!space) return
    const line = next
      ?.getContainer?.()
      ?.querySelector<HTMLElement>('.maplibregl-ctrl-attrib')
    space.replaceChildren(...(line ? [line] : []))
    if (!next) return
    shown.value = next
    next.on('move', readScale)
    readScale()
  },
  { immediate: true, flush: 'post' },
)

let observer: ResizeObserver | undefined
onMounted(() => {
  if (!margin.value || typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(() => {
    if (margin.value) emit('height', margin.value.offsetHeight)
  })
  observer.observe(margin.value)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  release()
})
</script>

<template>
  <div ref="margin" class="map-margin">
    <CompassRosette :map="shown" />
    <p v-if="scale" class="map-margin__scale">
      <span
        class="map-margin__bar"
        :style="{ width: `${scale.widthPx}px` }"
        aria-hidden="true"
      />
      {{ scale.label }}
    </p>
    <div ref="credits" class="map-margin__credits" />
    <div ref="note" class="map-margin__note" />
  </div>
</template>

<style scoped>
.map-margin {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--paper-gap);
  min-height: var(--paper-hit);
  background: var(--paper-bg);
  color: var(--paper-quiet);
  font: var(--paper-small);
}

.map-margin__scale {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--paper-gap);
}

/* The first half of the bar is full, as on a printed map. */
.map-margin__bar {
  height: calc(1.5 * var(--paper-unit));
  border: var(--paper-line);
  border-color: currentColor;
  background: linear-gradient(currentColor 0 0) no-repeat 0 / 50% 100%;
}

/* Beside the compass, a narrow column would break the credits into four lines. */
.map-margin__credits {
  display: grid;
  flex: 1 1 calc(2.5 * var(--paper-hit));
  align-items: center;
  min-height: var(--paper-hit);
  min-width: 0;
  text-align: end;
}

/* The line takes no space while it says nothing. */
.map-margin__note {
  flex: 0 0 100%;
  color: var(--paper-ink);
}

.map-margin__credits :deep(.maplibregl-ctrl-attrib) {
  margin: 0;
  padding: 0;
  background: none;
  color: inherit;
  font: inherit;
}

.map-margin__credits :deep(a) {
  display: inline-block;
  max-width: 100%;
  color: inherit;
  text-decoration: underline;
  overflow-wrap: anywhere;
}
</style>
