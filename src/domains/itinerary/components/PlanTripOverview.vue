<script setup lang="ts">
import { useId } from 'vue'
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
const uid = useId()
</script>

<template>
  <div class="plan-trip-overview" role="group" aria-label="Whole trip">
    <div
      v-for="(day, index) in days"
      :key="day.id"
      data-overview-row
      class="plan-trip-overview__row"
    >
      <button
        data-overview-day
        class="plan-trip-overview__day"
        :class="{ 'plan-trip-overview__day--today': day.id === todayId }"
        type="button"
        :aria-describedby="`${uid}-times-${index}`"
        @click="emit('selectDay', day.id)"
      >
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
      </button>
      <span class="plan-trip-overview__strip" aria-hidden="true">
        <DayInkStrip :id="`${uid}-times-${index}`" :items="day.items" />
      </span>
    </div>
  </div>
</template>

<style scoped>
.plan-trip-overview__row {
  position: relative;
  padding-block: var(--paper-gap);
  border-block-end: var(--paper-line);
}

.plan-trip-overview__day {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  width: 100%;
  text-align: start;
  gap: 0 var(--paper-gap);
  cursor: pointer;
}

/* The graph belongs to the button, but its six hour marks do not name the day. */
.plan-trip-overview__day::after {
  content: '';
  position: absolute;
  inset: 0;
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
  display: block;
  margin-block-start: var(--paper-gap);
  pointer-events: none;
}
</style>
