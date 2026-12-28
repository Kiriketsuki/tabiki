<script setup lang="ts">
import { onBeforeUnmount, shallowRef, useTemplateRef, watch } from 'vue'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { MAP_CREDIT } from '../services/map-credit'

/**
 * The credits stand beside the frame, so they cover no road. A live map brings its
 * own line, which follows its sources. Without the prop, the usual words stand here,
 * and `null` says that no map is there.
 */
const props = defineProps<{ map?: MapLibreMap | null }>()

const space = useTemplateRef<HTMLElement>('space')
const isLive = shallowRef(false)

watch(
  [() => props.map, space],
  ([map, element]) => {
    if (!element) return
    const line = map
      ?.getContainer?.()
      ?.querySelector<HTMLElement>('.maplibregl-ctrl-attrib')
    element.replaceChildren(...(line ? [line] : []))
    isLive.value = Boolean(line)
  },
  { immediate: true, flush: 'post' },
)
onBeforeUnmount(() => space.value?.replaceChildren())
</script>

<template>
  <div class="map-credits">
    <div v-show="isLive" ref="space" />
    <!-- The words are a constant of the app. -->
    <!-- eslint-disable-next-line vue/no-v-html -->
    <div v-if="map === undefined" v-html="MAP_CREDIT" />
  </div>
</template>

<style scoped>
/* In a narrower column, the credits would break into four lines. They then take a
   line of their own. */
.map-credits {
  display: grid;
  flex: 1 1 calc(3.75 * var(--paper-hit));
  align-items: center;
  /* The margin keeps its height also while a map has no credits. */
  min-height: var(--paper-hit);
  min-width: 0;
  color: var(--paper-quiet);
  font: var(--paper-small);
  text-align: end;
}

.map-credits :deep(.maplibregl-ctrl-attrib) {
  margin: 0;
  padding: 0;
  background: none;
  color: inherit;
  font: inherit;
}

/* A link breaks only when it is wider than the column, so no sign ends a line. */
.map-credits :deep(a) {
  display: inline-block;
  min-block-size: 0;
  min-inline-size: 0;
  max-width: 100%;
  color: inherit;
  text-decoration: underline;
  overflow-wrap: anywhere;
}
</style>
