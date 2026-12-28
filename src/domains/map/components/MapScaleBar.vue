<script setup lang="ts">
import type { MapScale } from '../utils/map-scale'

/** Without a scale, its room stays, so nothing moves when the scale comes. */
defineProps<{ scale: MapScale | null }>()
</script>

<template>
  <p class="map-scale">
    <template v-if="scale">
      <span
        class="map-scale__bar"
        :style="{ width: `${scale.widthPx}px` }"
        aria-hidden="true"
      />
      {{ scale.label }}
    </template>
  </p>
</template>

<style scoped>
.map-scale {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--paper-gap);
  min-inline-size: calc(2.5 * var(--paper-hit));
  color: var(--paper-quiet);
  font: var(--paper-small);
  white-space: nowrap;
}

/* The first half of the bar is full, as on a printed map. */
.map-scale__bar {
  height: calc(1.5 * var(--paper-unit));
  border: var(--paper-line);
  border-color: currentColor;
  background: linear-gradient(currentColor 0 0) no-repeat 0 / 50% 100%;
}
</style>
