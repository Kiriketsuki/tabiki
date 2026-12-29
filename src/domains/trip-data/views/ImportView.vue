<script setup lang="ts">
import { PaperSheet, PaperTitle } from '@/shared/ui/paper'
import ImportFlow from '../components/ImportFlow.vue'
</script>

<template>
  <PaperSheet class="import-view" follow-focus>
    <PaperTitle title="Import trip" />
    <ImportFlow />
  </PaperSheet>
</template>

<style scoped>
.import-view {
  max-inline-size: calc(12 * var(--paper-hit));
  min-block-size: 100%;
  grid-template-rows: auto 1fr;
}
</style>
