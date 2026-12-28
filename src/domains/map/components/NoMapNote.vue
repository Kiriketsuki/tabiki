<script setup lang="ts">
import { NO_MAP_WORDS } from '../utils/can-draw'
</script>

<template>
  <p class="no-map" role="status">{{ NO_MAP_WORDS }}</p>
</template>

<style scoped>
/* The frame of a map, but only as high as its words. */
.no-map {
  border: var(--paper-frame);
  margin-block-end: var(--paper-gap);
  padding: var(--paper-gap) var(--paper-margin);
  color: var(--paper-ink);
  font: var(--paper-text);
}
</style>
