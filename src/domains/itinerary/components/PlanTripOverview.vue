<script setup lang="ts">
import DayInkStrip from './DayInkStrip.vue'
import { dayWords } from '@/shared/date-words'
import type { PersistedItem } from '../models/persisted'

export interface PlanDay {
  id: string
  dateISO: string
  label: string
  items: ReadonlyArray<PersistedItem>
}

interface Props {
  days: ReadonlyArray<PlanDay>
  todayId?: string | null
}

withDefaults(defineProps<Props>(), {
  todayId: null,
})

const emit = defineEmits<{
  (e: 'selectDay', id: string): void
}>()
</script>

<template>
  <div class="plan-trip-overview" aria-label="Whole trip">
    <article
      v-for="day in days"
      :key="day.id"
      data-overview-day
      class="plan-trip-overview__day"
      :class="{ 'plan-trip-overview__day--today': day.id === todayId }"
      role="button"
      tabindex="0"
      @click="emit('selectDay', day.id)"
      @keydown.enter="emit('selectDay', day.id)"
      @keydown.space.prevent="emit('selectDay', day.id)"
    >
      <header class="plan-trip-overview__head">
        <span class="plan-trip-overview__label tabiki-hand">{{
          day.label
        }}</span>
        <span class="plan-trip-overview__date">{{
          dayWords(day.dateISO)
        }}</span>
        <span class="plan-trip-overview__count"
          >{{ day.items.length }}
          {{ day.items.length === 1 ? 'stop' : 'stops' }}</span
        >
      </header>
      <div class="plan-trip-overview__strip">
        <DayInkStrip :items="day.items" :day-label="day.label" />
      </div>
    </article>
  </div>
</template>

<style scoped>
.plan-trip-overview__day {
  padding-block: var(--paper-gap);
  border-block-end: var(--paper-line);
  /* The choice of the view lies over the end of the list. */
  scroll-margin-block-end: calc(var(--paper-hit) + 3 * var(--paper-gap));
  cursor: pointer;
}

.plan-trip-overview__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 var(--paper-gap);
}

.plan-trip-overview__label {
  font: var(--paper-text);
  font-family: var(--paper-hand);
}

.plan-trip-overview__date,
.plan-trip-overview__count {
  color: var(--paper-quiet);
  font: var(--paper-small);
}

.plan-trip-overview__day--today .plan-trip-overview__date {
  color: var(--paper-pen);
}

.plan-trip-overview__count {
  margin-inline-start: auto;
}

.plan-trip-overview__strip {
  margin-block-start: var(--paper-gap);
  pointer-events: none;
}
</style>
