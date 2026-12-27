<script setup lang="ts">
import DayInkStrip from './DayInkStrip.vue'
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
      class="plan-trip-overview__day"
      :class="{ 'plan-trip-overview__day--today': day.id === todayId }"
      role="button"
      tabindex="0"
      @click="emit('selectDay', day.id)"
      @keydown.enter="emit('selectDay', day.id)"
      @keydown.space.prevent="emit('selectDay', day.id)"
    >
      <header class="plan-trip-overview__head">
        <span class="plan-trip-overview__label">{{ day.label }}</span>
        <span class="plan-trip-overview__date mono">{{ day.dateISO }}</span>
        <span class="plan-trip-overview__count mono"
          >{{ day.items.length }}
          {{ day.items.length === 1 ? 'stop' : 'stops' }}</span
        >
      </header>
      <div class="plan-trip-overview__strip">
        <DayInkStrip
          :items="day.items"
          :day-label="day.label"
          :px-per-hour="22"
        />
      </div>
    </article>
  </div>
</template>

<style scoped>
.plan-trip-overview {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 0 12px 40px;
  color: var(--color-ink);
  font-family: var(--font-body);
}

.plan-trip-overview__day {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px;
  border: 1px solid var(--color-edge);
  border-radius: var(--radius-paper);
  cursor: pointer;
  transition: border-color var(--motion-feedback) var(--ease-standard);
}

.plan-trip-overview__day:hover {
  border-color: var(--color-accent-primary);
}

.plan-trip-overview__day:focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 1px;
}

.plan-trip-overview__day--today {
  border-color: var(--color-accent-primary);
}

.plan-trip-overview__head {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.plan-trip-overview__label {
  font-family: var(--font-display);
  font-size: var(--text-sm);
  color: var(--color-ink);
}

.plan-trip-overview__date {
  font-size: 10px;
  color: var(--color-pencil);
}

.plan-trip-overview__count {
  margin-left: auto;
  font-size: 10px;
  color: var(--color-ink-dim);
}

.plan-trip-overview__strip {
  max-height: 180px;
  overflow: hidden;
  pointer-events: none;
}

.mono {
  font-family: var(--font-mono);
}
</style>
