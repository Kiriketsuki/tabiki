<script setup lang="ts">
/** Without a scale, its room stays, so nothing moves when the scale comes. */
defineProps<{
  scale: { readonly label: string; readonly widthPx: number } | null
  /** With much larger text on a small phone, the credits get the whole line. */
  yields?: boolean
}>()
</script>

<template>
  <p class="map-scale" :class="{ 'map-scale--yields': yields }">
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
  /* The room of the longest bar with the longest words. It never changes, so the
     credits beside it keep their lines. */
  min-inline-size: calc(2 * var(--paper-hit) + var(--paper-margin));
  color: var(--paper-quiet);
  font: var(--paper-small);
  white-space: nowrap;
}

/* It also keeps the height of its words. */
.map-scale:empty::before {
  content: '\00a0';
}

/* The first half of the bar is full, as on a printed map. */
.map-scale__bar {
  height: calc(1.5 * var(--paper-unit));
  border: var(--paper-line);
  border-color: currentColor;
  background: linear-gradient(currentColor 0 0) no-repeat 0 / 50% 100%;
}

@container (width < 15.5rem) {
  .map-scale--yields {
    display: none;
  }
}
</style>
