<script setup lang="ts">
import { PaperMissing } from '@/shared/ui/paper'
import { MISSING_TRIP, type MissingReason } from '../missing-trip'

defineProps<{ because: MissingReason }>()
</script>

<template>
  <PaperMissing
    class="trip-missing"
    :title="MISSING_TRIP[because].title"
    :next-step="MISSING_TRIP[because].nextStep"
    to="/"
    action="See all trips"
  />
</template>

<style scoped>
.trip-missing {
  padding-inline: var(--paper-margin);
}
</style>
