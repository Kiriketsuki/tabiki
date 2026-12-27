<script setup lang="ts">
import { dayWords } from '@/domains/itinerary/utils/date-words'
import type { DayConflict } from '@/domains/trip-data/types/import-types'

defineProps<{ conflict: DayConflict }>()
</script>

<template>
  <h2 class="day-title">
    <span
      >Day {{ conflict.existingDay.day_number }} ·
      {{ dayWords(conflict.date) }}</span
    >
    <bdi v-if="conflict.existingDay.title" dir="auto" class="tabiki-hand">{{
      conflict.existingDay.title
    }}</bdi>
  </h2>
</template>

<style scoped>
.day-title {
  display: grid;
  color: inherit;
  font: var(--paper-text);
  font-weight: 700;
}

.day-title bdi {
  font-size: var(--text-2xl);
  overflow-wrap: anywhere;
}
</style>
