<script setup lang="ts">
import { durationText } from '@/domains/today/today-text'

defineProps<{ startTime: string; durationMinutes: number }>()
</script>

<template>
  <li class="free-time">
    <small>{{ startTime }}</small>
    <small>Free time · {{ durationText(durationMinutes) }}</small>
  </li>
</template>

<style scoped>
.free-time {
  display: grid;
  grid-template-columns: var(
    --paper-gap-columns,
    calc(var(--paper-hit) + var(--paper-margin)) 1fr
  );
  gap: var(--paper-gap);
  padding-block: var(--paper-unit);
  border-block-end: var(--paper-fold);
}
</style>
