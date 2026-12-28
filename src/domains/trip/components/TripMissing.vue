<script setup lang="ts">
import { PaperTitle } from '@/shared/ui/paper'
import { MISSING_TRIP, type MissingReason } from '../missing-trip'

defineProps<{ because: MissingReason }>()
</script>

<template>
  <div class="trip-missing" role="alert">
    <PaperTitle :title="MISSING_TRIP[because].title" />
    <p>{{ MISSING_TRIP[because].nextStep }}</p>
    <RouterLink to="/" class="paper-button" data-kind="primary">
      See all trips
    </RouterLink>
  </div>
</template>

<style scoped>
.trip-missing {
  display: grid;
  align-content: start;
  justify-items: start;
  gap: var(--paper-gap);
  padding-inline: var(--paper-margin);
}

.trip-missing > a {
  margin-block-start: var(--paper-gap);
}
</style>
