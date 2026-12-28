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
import MapCredits from './MapCredits.vue'
import { PaperScale } from '@/shared/ui/paper'

const props = defineProps<{
  /** Missing while the map is on its way, and `null` without a map. */
  map?: MapLibreMap | null
  /** The page has no room for one line more. */
  isTight?: boolean
}>()
const emit = defineEmits<{ height: [px: number] }>()

const margin = useTemplateRef<HTMLElement>('margin')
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

watch(
  () => props.map,
  (next) => {
    release()
    if (!next) return
    shown.value = next
    next.on('move', readScale)
    readScale()
  },
  { immediate: true },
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
    <PaperScale :scale="scale" :yields="isTight" />
    <MapCredits :map="map" />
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

/* The line takes no space while it says nothing. */
.map-margin__note {
  flex: 0 0 100%;
  color: var(--paper-ink);
}
</style>
