<script lang="ts">
import type { PersistedItem } from '../models/persisted'

export interface PlanDay {
  id: string
  dateISO: string
  label: string
  items: ReadonlyArray<PersistedItem>
}

// Shared visible-window defaults — imported by SheetPlanTab so windowLabel
// stays in sync with what PlanHourColumn actually renders.
export const DEFAULT_HOUR_START = 6
export const DEFAULT_HOUR_END = 22
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { dayWords, timeWords } from '@/shared/date-words'

interface Props {
  day: PlanDay
  dayStart?: number
  dayEnd?: number
}

const props = withDefaults(defineProps<Props>(), {
  dayStart: DEFAULT_HOUR_START,
  dayEnd: DEFAULT_HOUR_END,
})

const emit = defineEmits<{
  (e: 'selectItem', id: string): void
}>()

const PX_PER_HOUR = 60
const GRID_TOP = 8

const totalHours = computed(() => props.dayEnd - props.dayStart)
const gridHeight = computed(() => totalHours.value * PX_PER_HOUR)

const parseTime = (hhmm?: string): number | null => {
  if (!hhmm) return null
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm)
  if (!m) return null
  const h = Number(m[1])
  const mm = Number(m[2])
  if (h < 0 || h > 23 || mm < 0 || mm > 59) return null
  return h + mm / 60
}

interface PositionedItem {
  item: PersistedItem
  top: number
  height: number
}

const scheduledItems = computed<PositionedItem[]>(() => {
  const out: PositionedItem[] = []
  for (const item of props.day.items) {
    const start = parseTime(item.time_start)
    if (start == null) continue
    const end = parseTime(item.time_end) ?? start + 0.5
    // Skip items whose window is entirely outside the visible day, and skip
    // midnight-wrap items (end <= start) — they need a different rendering.
    if (end <= start) continue
    if (end <= props.dayStart || start >= props.dayEnd) continue
    const clampStart = Math.max(props.dayStart, Math.min(props.dayEnd, start))
    const clampEnd = Math.max(props.dayStart, Math.min(props.dayEnd, end))
    const top = (clampStart - props.dayStart) * PX_PER_HOUR + GRID_TOP
    const height = Math.max(
      PX_PER_HOUR * 0.4,
      (clampEnd - clampStart) * PX_PER_HOUR,
    )
    out.push({ item, top, height })
  }
  // The buttons follow the same order as the marks, even after a time changes.
  return out.sort((a, b) => a.top - b.top)
})

type UnscheduledReason = 'no-time' | 'wrap' | 'out-of-range'

interface UnscheduledEntry {
  item: PersistedItem
  reason: UnscheduledReason
}

const REASON_LABEL: Record<UnscheduledReason, string> = {
  'no-time': 'No time',
  wrap: 'Ends after midnight',
  'out-of-range': 'Early or late',
}

const unscheduledItems = computed<UnscheduledEntry[]>(() => {
  const out: UnscheduledEntry[] = []
  for (const item of props.day.items) {
    const start = parseTime(item.time_start)
    if (start == null) {
      out.push({ item, reason: 'no-time' })
      continue
    }
    const end = parseTime(item.time_end) ?? start + 0.5
    if (end <= start) {
      out.push({ item, reason: 'wrap' })
    } else if (end <= props.dayStart || start >= props.dayEnd) {
      out.push({ item, reason: 'out-of-range' })
    }
  }
  return out
})

const hourLabels = computed(() => {
  const labels: Array<{ hour: number; label: string; y: number }> = []
  for (let h = props.dayStart; h <= props.dayEnd; h++) {
    labels.push({
      hour: h,
      label: `${String(h).padStart(2, '0')}:00`,
      y: (h - props.dayStart) * PX_PER_HOUR + GRID_TOP,
    })
  }
  return labels
})
</script>

<template>
  <div class="plan-hour-column" role="group" aria-label="Hour by hour">
    <header class="plan-hour-column__head">
      <h3 class="plan-hour-column__title tabiki-hand">{{ day.label }}</h3>
      <span class="plan-hour-column__date">{{ dayWords(day.dateISO) }}</span>
    </header>

    <div
      class="plan-hour-column__grid paper-hours"
      :style="{ '--hours-height': `${gridHeight + GRID_TOP}px` }"
    >
      <!-- Hour lines -->
      <div
        v-for="tick in hourLabels"
        :key="tick.hour"
        class="plan-hour-column__tick"
        aria-hidden="true"
        :style="{ top: `${tick.y}px` }"
      >
        <span class="plan-hour-column__tick-label">{{ tick.label }}</span>
        <span class="plan-hour-column__tick-line" />
      </div>

      <!-- Positioned items -->
      <button
        v-for="pos in scheduledItems"
        :key="pos.item.id"
        type="button"
        class="plan-hour-column__item"
        :style="{ top: `${pos.top}px`, '--stop-height': `${pos.height}px` }"
        @click="emit('selectItem', pos.item.id)"
      >
        <span class="plan-hour-column__item-name">{{ pos.item.name }}</span>
        <span v-if="pos.item.time_start" class="plan-hour-column__item-time">
          {{ timeWords(pos.item.time_start, pos.item.time_end) }}
        </span>
      </button>
    </div>

    <!-- Unscheduled bucket -->
    <section
      v-if="unscheduledItems.length > 0"
      class="plan-hour-column__unscheduled"
      aria-label="Other stops of this day"
    >
      <h4 class="plan-hour-column__unscheduled-title">Other stops</h4>
      <ul class="plan-hour-column__unscheduled-list">
        <li
          v-for="entry in unscheduledItems"
          :key="entry.item.id"
          class="plan-hour-column__unscheduled-item"
        >
          <button
            type="button"
            class="plan-hour-column__unscheduled-btn"
            @click="emit('selectItem', entry.item.id)"
          >
            <span class="plan-hour-column__unscheduled-name">{{
              entry.item.name
            }}</span>
            <span
              class="plan-hour-column__unscheduled-reason"
              :data-reason="entry.reason"
              :title="REASON_LABEL[entry.reason]"
              >{{ REASON_LABEL[entry.reason] }}</span
            >
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.plan-hour-column {
  padding-block: var(--paper-gap) var(--paper-section);
}

.plan-hour-column__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0 var(--paper-gap);
}

.plan-hour-column__title {
  color: inherit;
  font: var(--paper-title);
  font-family: var(--paper-hand);
  font-weight: 400;
}

.plan-hour-column__date,
.plan-hour-column__tick-label,
.plan-hour-column__item-time,
.plan-hour-column__unscheduled-reason {
  color: var(--paper-quiet);
  font: var(--paper-small);
}

.plan-hour-column__grid {
  position: relative;
  margin-block-start: var(--paper-gap);
}

.plan-hour-column__tick {
  position: absolute;
  inset-inline: 0;
  gap: var(--paper-gap);
  pointer-events: none;
}

.plan-hour-column__tick-label {
  flex: none;
  width: calc(var(--paper-hit) - var(--paper-gap));
}

.plan-hour-column__tick-line {
  flex: 1;
  border-block-start: var(--paper-line);
}

.plan-hour-column__item {
  inset-inline: var(--paper-hit) 0;
  display: flex;
  flex-wrap: wrap;
  align-content: start;
  gap: 0 var(--paper-gap);
  min-height: var(--paper-section);
  padding-inline: var(--paper-gap);
  overflow: hidden;
  border-inline-start: var(--paper-frame);
  border-color: var(--paper-pen);
  background: var(--paper-panel);
  text-align: start;
  cursor: pointer;
}

.plan-hour-column__item-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: var(--paper-name-wrap, nowrap);
}

.plan-hour-column__unscheduled {
  margin-block-start: var(--paper-margin);
  padding-block-start: var(--paper-gap);
  border-block-start: var(--paper-fold);
}

.plan-hour-column__unscheduled-title {
  color: inherit;
  font: var(--paper-text);
  font-weight: 700;
}

.plan-hour-column__unscheduled-list {
  padding: 0;
  list-style: none;
}

.plan-hour-column__unscheduled-btn {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--paper-gap);
  width: 100%;
  min-height: var(--paper-hit);
  border-block-end: var(--paper-line);
  text-align: start;
  cursor: pointer;
}

.plan-hour-column__unscheduled-reason {
  flex: none;
}
</style>
