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
  return out
})

type UnscheduledReason = 'no-time' | 'wrap' | 'out-of-range'

interface UnscheduledEntry {
  item: PersistedItem
  reason: UnscheduledReason
}

const REASON_LABEL: Record<UnscheduledReason, string> = {
  'no-time': 'No time set',
  wrap: 'Crosses midnight',
  'out-of-range': `Outside ${String(DEFAULT_HOUR_START).padStart(2, '0')}:00–${String(DEFAULT_HOUR_END).padStart(2, '0')}:00`,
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

const categoryColor = (category?: string): string => {
  const c = (category ?? '').toLowerCase()
  if (c.includes('transport') || c.includes('transit'))
    return 'var(--color-accent-info)'
  if (c.includes('lodging') || c.includes('hotel') || c.includes('stay'))
    return 'var(--color-accent-decorative)'
  if (c.includes('food') || c.includes('meal') || c.includes('eat'))
    return 'var(--color-accent-primary)'
  if (c.includes('hike') || c.includes('outdoor') || c.includes('trail'))
    return 'var(--color-accent-success)'
  return 'var(--color-accent-primary)'
}
</script>

<template>
  <div class="plan-hour-column" aria-label="Hour view">
    <header class="plan-hour-column__head">
      <h3 class="plan-hour-column__title">{{ day.label }}</h3>
      <span class="plan-hour-column__date mono">{{ day.dateISO }}</span>
    </header>

    <div
      class="plan-hour-column__grid"
      :style="{ height: `${gridHeight + GRID_TOP}px` }"
    >
      <!-- Hour lines -->
      <div
        v-for="tick in hourLabels"
        :key="tick.hour"
        class="plan-hour-column__tick"
        :style="{ top: `${tick.y}px` }"
      >
        <span class="plan-hour-column__tick-label mono">{{ tick.label }}</span>
        <span class="plan-hour-column__tick-line" />
      </div>

      <!-- Positioned items -->
      <button
        v-for="pos in scheduledItems"
        :key="pos.item.id"
        type="button"
        class="plan-hour-column__item"
        :style="{
          top: `${pos.top}px`,
          height: `${pos.height}px`,
          '--item-color': categoryColor(pos.item.category ?? pos.item.type),
        }"
        :aria-label="`${pos.item.name} at ${pos.item.time_start}`"
        @click="emit('selectItem', pos.item.id)"
      >
        <span class="plan-hour-column__item-name">{{ pos.item.name }}</span>
        <span
          v-if="pos.item.time_start"
          class="plan-hour-column__item-time mono"
        >
          {{ pos.item.time_start
          }}{{ pos.item.time_end ? ` – ${pos.item.time_end}` : '' }}
        </span>
      </button>
    </div>

    <!-- Unscheduled bucket -->
    <section
      v-if="unscheduledItems.length > 0"
      class="plan-hour-column__unscheduled"
      aria-label="Unscheduled items"
    >
      <h4 class="plan-hour-column__unscheduled-title">Unscheduled</h4>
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
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 0 12px 40px;
  color: var(--color-ink);
  font-family: var(--font-body);
}

.plan-hour-column__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.plan-hour-column__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--text-lg);
  color: var(--color-ink);
}

.plan-hour-column__date {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-pencil);
}

.plan-hour-column__grid {
  position: relative;
  margin-top: 4px;
}

.plan-hour-column__tick {
  position: absolute;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  pointer-events: none;
}

.plan-hour-column__tick-label {
  flex-shrink: 0;
  width: 42px;
  text-align: right;
  font-size: 10px;
  color: var(--color-pencil);
}

.plan-hour-column__tick-line {
  flex: 1;
  height: 0;
  border-top: 1px dashed var(--color-rule);
}

.plan-hour-column__item {
  position: absolute;
  left: 56px;
  right: 8px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  padding: 4px 10px;
  border: 0;
  border-left: 3px solid var(--item-color, var(--color-accent-primary));
  background: color-mix(
    in oklch,
    var(--item-color, var(--color-accent-primary)) 8%,
    var(--color-surface)
  );
  border-radius: var(--radius-stamp);
  cursor: pointer;
  text-align: left;
  overflow: hidden;
  min-height: 24px;
  font-family: var(--font-body);
}

.plan-hour-column__item:hover {
  background: color-mix(
    in oklch,
    var(--item-color, var(--color-accent-primary)) 14%,
    var(--color-surface)
  );
}

.plan-hour-column__item:focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 1px;
}

.plan-hour-column__item-name {
  font-size: var(--text-sm);
  color: var(--color-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.plan-hour-column__item-time {
  font-size: 10px;
  color: var(--color-pencil);
}

.plan-hour-column__unscheduled {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--color-rule);
}

.plan-hour-column__unscheduled-title {
  margin: 0 0 8px;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-ink-dim);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.plan-hour-column__unscheduled-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.plan-hour-column__unscheduled-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 6px 10px;
  border: 1px dashed var(--color-edge);
  background: transparent;
  border-radius: var(--radius-stamp);
  cursor: pointer;
  text-align: left;
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink-dim);
}

.plan-hour-column__unscheduled-btn:hover {
  border-color: var(--color-accent-primary);
  color: var(--color-ink);
}

.plan-hour-column__unscheduled-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plan-hour-column__unscheduled-reason {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: var(--radius-stamp);
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--color-pencil);
  background: color-mix(in oklch, var(--color-rule) 40%, transparent);
}

.plan-hour-column__unscheduled-reason[data-reason='wrap'] {
  color: var(--color-accent-danger);
  background: color-mix(in oklch, var(--color-accent-danger) 12%, transparent);
}

.plan-hour-column__unscheduled-reason[data-reason='out-of-range'] {
  color: var(--color-accent-info);
  background: color-mix(in oklch, var(--color-accent-info) 12%, transparent);
}

.mono {
  font-family: var(--font-mono);
}
</style>
