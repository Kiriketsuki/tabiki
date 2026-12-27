<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import DayList from './DayList.vue'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import { useDayExpansion } from '../composables/use-day-expansion'
import DateRangeWarning from './DateRangeWarning.vue'
import PlanHourColumn, {
  DEFAULT_HOUR_END,
  DEFAULT_HOUR_START,
} from './PlanHourColumn.vue'
import PlanTripOverview from './PlanTripOverview.vue'
import UnscheduledSwimlane from './UnscheduledSwimlane.vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '../models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'

interface AdaptedPlanDay {
  id: string
  dateISO: string
  label: string
  items: ReadonlyArray<PersistedItem>
}

interface Props {
  days: ReadonlyArray<PersistedDay>
  itemsByDayId: ReadonlyMap<string, ReadonlyArray<PersistedItem>>
  todayId?: string | null
  /** The day that opens by itself, such as today on a travel day. */
  openDayId?: string | null
  tripTitle?: string
  outOfRangeDayCount?: number
  doubleDates?: ReadonlyArray<string>
  unscheduledPins?: ReadonlyArray<PersistedPin>
  assigningPinId?: string | null
  highlightedDayNumbers?: ReadonlyArray<number>
  /** Empty days outside the trip dates or without a date. */
  removableDayCount?: number
}

const props = withDefaults(defineProps<Props>(), {
  todayId: null,
  openDayId: null,
  tripTitle: '',
  outOfRangeDayCount: 0,
  doubleDates: () => [],
  unscheduledPins: () => [],
  assigningPinId: null,
  highlightedDayNumbers: () => [],
  removableDayCount: 0,
})

const readOnly = useTripReadOnly()

const emit = defineEmits<{
  (e: 'createItem', dayId: string): void
  (e: 'selectItem', item: PersistedItem): void
  (e: 'addDay'): void
  (e: 'removeEmptyDays'): void
  (e: 'assignPin', payload: { pin: PersistedPin; dayId: string }): void
}>()

const expandedItemId = ref<string | null>(null)
const scrubberExpanded = ref(false)
const zoom = ref<'hour' | 'day' | 'trip'>('day')
const ZOOM_LABELS = {
  hour: 'By hour',
  day: 'By day',
  trip: 'Whole trip',
} as const

const { isExpanded, toggle, expand, expandAll, collapseAll } = useDayExpansion()

const root = useTemplateRef<HTMLElement>('root')
watch(
  () => props.openDayId,
  async (dayId) => {
    if (!dayId) return
    expand(dayId)
    await nextTick()
    root.value
      ?.querySelector(`[data-day-id="${CSS.escape(dayId)}"]`)
      ?.scrollIntoView({ block: 'start', behavior: 'instant' })
  },
  { immediate: true, flush: 'post' },
)

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function getDayItems(dayId: string): ReadonlyArray<PersistedItem> {
  return props.itemsByDayId.get(dayId) ?? []
}

const adaptedDays = computed<ReadonlyArray<AdaptedPlanDay>>(() =>
  props.days.map((day) => ({
    id: day.id,
    dateISO: day.date,
    label: day.title ?? `Day ${day.day_number}`,
    items: getDayItems(day.id),
  })),
)

const hasItineraryItems = computed(() =>
  props.days.some((day) => getDayItems(day.id).length > 0),
)

const showInlineEmptyState = computed(
  () => !hasItineraryItems.value && props.unscheduledPins.length === 0,
)

/** The day that a person sees before they choose one. */
const firstDay = computed(
  () =>
    adaptedDays.value.find((day) => day.id === props.todayId) ??
    adaptedDays.value[0],
)

const windowLabel = computed(() => {
  if (zoom.value === 'trip') return 'Trip'
  const day =
    adaptedDays.value.find((candidate) =>
      candidate.items.some((item) => item.id === expandedItemId.value),
    ) ?? firstDay.value

  if (!day) return '—'

  const dayIndex =
    adaptedDays.value.findIndex((candidate) => candidate.id === day.id) + 1
  const dayLabel = `D${Math.max(1, dayIndex)}`

  if (zoom.value === 'day') return dayLabel

  return `${dayLabel} · ${pad2(DEFAULT_HOUR_START)}:00 → ${pad2(DEFAULT_HOUR_END)}:00`
})

function handleSelect(itemId: string): void {
  expandedItemId.value = expandedItemId.value === itemId ? null : itemId
}

function handleSelectDay(dayId: string): void {
  const day = adaptedDays.value.find((candidate) => candidate.id === dayId)
  expandedItemId.value = day?.items[0]?.id ?? null
  zoom.value = 'day'
}

const waveHeight = 56
const dayMinWidth = 48

const waveformDays = computed(() =>
  adaptedDays.value.map((day, index) => {
    const density = Math.min(1, day.items.length / 8)
    const peak = 8 + density * (waveHeight - 16)
    const startY = waveHeight - 6
    const peakY = waveHeight - 6 - peak

    return {
      id: day.id,
      index,
      isToday: day.id === props.todayId,
      path: `M 0 ${startY} Q ${dayMinWidth / 2} ${peakY} ${dayMinWidth} ${startY} Z`,
    }
  }),
)

const waveWidth = computed(() => waveformDays.value.length * dayMinWidth)

const focusedDay = computed(() => {
  if (adaptedDays.value.length === 0) return null

  const expanded = adaptedDays.value.find((day) =>
    day.items.some((item) => item.id === expandedItemId.value),
  )

  return expanded ?? firstDay.value ?? null
})
</script>

<template>
  <section ref="root" class="plan-tab" aria-label="Plan">
    <div class="plan-tab__waveform-wrap">
      <svg
        class="plan-tab__waveform"
        :viewBox="`0 0 ${waveWidth} ${waveHeight}`"
        :width="waveWidth"
        :height="waveHeight"
        role="img"
        :aria-label="`${tripTitle || 'Trip'}, ${days.length} days`"
      >
        <defs>
          <linearGradient id="plan-wave-fill" x1="0" x2="0" y1="0" y2="1">
            <stop
              offset="0%"
              stop-color="var(--color-accent-primary)"
              stop-opacity="0.6"
            />
            <stop
              offset="100%"
              stop-color="var(--color-accent-primary)"
              stop-opacity="0.12"
            />
          </linearGradient>
        </defs>
        <line
          x1="0"
          :x2="waveWidth"
          :y1="waveHeight - 6"
          :y2="waveHeight - 6"
          stroke="var(--color-rule)"
          stroke-width="0.5"
        />
        <g
          v-for="day in waveformDays"
          :key="day.id"
          :transform="`translate(${day.index * dayMinWidth}, 0)`"
        >
          <path
            :d="day.path"
            fill="url(#plan-wave-fill)"
            stroke="var(--color-accent-primary)"
            stroke-opacity="0.4"
            stroke-width="0.8"
          />
          <text
            :x="dayMinWidth / 2"
            :y="waveHeight - 1"
            text-anchor="middle"
            font-family="JetBrains Mono, monospace"
            font-size="8"
            fill="var(--color-pencil)"
          >
            D{{ day.index + 1 }}
          </text>
          <line
            v-if="day.isToday"
            :x1="dayMinWidth / 2"
            :x2="dayMinWidth / 2"
            y1="2"
            :y2="waveHeight - 8"
            stroke="var(--color-accent-danger)"
            stroke-width="1"
            stroke-dasharray="2 2"
          />
        </g>
      </svg>
    </div>

    <div
      class="plan-tab__scrubber"
      :class="{ 'plan-tab__scrubber--open': scrubberExpanded }"
    >
      <div class="plan-tab__scrubber-header">
        <button
          type="button"
          class="plan-tab__scrubber-toggle"
          :aria-expanded="scrubberExpanded"
          @click="scrubberExpanded = !scrubberExpanded"
        >
          <span class="mono">{{ windowLabel }}</span>
          <FieldIcon
            :name="scrubberExpanded ? 'up' : 'down'"
            width="10"
            height="10"
          />
        </button>
      </div>
      <div v-if="scrubberExpanded" class="plan-tab__scrubber-panel">
        <div class="plan-tab__zoom" role="group" aria-label="Show">
          <button
            v-for="currentZoom in ['hour', 'day', 'trip'] as const"
            :key="currentZoom"
            type="button"
            class="plan-tab__zoom-btn"
            :class="{ 'plan-tab__zoom-btn--active': zoom === currentZoom }"
            @click="zoom = currentZoom"
          >
            {{ ZOOM_LABELS[currentZoom] }}
          </button>
        </div>
      </div>
    </div>

    <DateRangeWarning
      :out-of-range-day-count="outOfRangeDayCount"
      :double-dates="readOnly ? [] : doubleDates"
      :removable-day-count="readOnly ? 0 : removableDayCount"
      @remove="emit('removeEmptyDays')"
    />

    <UnscheduledSwimlane
      :pins="unscheduledPins"
      :days="days"
      :assigning-pin-id="assigningPinId"
      @assign="emit('assignPin', $event)"
    />

    <p v-if="showInlineEmptyState" class="plan-tab__inline-empty" role="status">
      {{
        readOnly
          ? 'This trip has no stops yet.'
          : 'Tap the map or add a stop to start your plan.'
      }}
    </p>

    <DayList
      v-if="zoom === 'day'"
      class="plan-tab__days"
      :days="days"
      :items-by-day-id="itemsByDayId"
      :highlighted-day-numbers="highlightedDayNumbers"
      :is-expanded="isExpanded"
      :toggle="toggle"
      :expand-all="expandAll"
      :collapse-all="collapseAll"
      @add-day="emit('addDay')"
      @create-item="(dayId) => emit('createItem', dayId)"
      @select-item="(item) => emit('selectItem', item)"
    />

    <PlanHourColumn
      v-else-if="zoom === 'hour' && focusedDay"
      :day="focusedDay"
      @select-item="handleSelect"
    />

    <div
      v-else-if="zoom === 'hour' && !focusedDay"
      class="plan-tab__hour-empty"
      role="status"
    >
      <p class="plan-tab__hour-empty-title">
        <FieldIcon name="empty" /> No days yet
      </p>
      <p v-if="!readOnly" class="plan-tab__hour-empty-hint">
        <FieldIcon name="add" /> Add a day to see it hour by hour.
      </p>
      <button
        v-if="!readOnly"
        type="button"
        class="plan-tab__hour-empty-btn"
        @click="emit('addDay')"
      >
        <FieldIcon name="add" /> Add day
      </button>
    </div>

    <PlanTripOverview
      v-else-if="zoom === 'trip'"
      :days="adaptedDays"
      :today-id="todayId"
      @select-day="handleSelectDay"
    />
  </section>
</template>

<style scoped>
.plan-tab {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px 0;
  color: var(--color-ink);
  font-family: var(--font-body);
}

.plan-tab__waveform-wrap {
  overflow-x: auto;
  padding: 0 12px;
}

.plan-tab__waveform {
  display: block;
  min-width: 100%;
}

.plan-tab__scrubber {
  margin: 0 12px;
  border: 1px solid var(--color-edge);
  border-radius: var(--radius-paper);
  background: var(--color-surface);
}

.plan-tab__scrubber-header {
  display: flex;
  align-items: center;
}

.plan-tab__scrubber-toggle {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  background: transparent;
  border: 0;
  color: var(--color-ink);
  cursor: pointer;
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  min-height: var(--tap-target);
}

.plan-tab__scrubber-panel {
  padding: 10px 12px 12px;
  border-top: 1px dashed var(--color-rule);
}

.plan-tab__zoom {
  display: inline-flex;
  gap: 4px;
}

.plan-tab__zoom-btn {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  padding: 4px 10px;
  border: 1px solid var(--color-edge);
  background: var(--color-surface);
  color: var(--color-ink-dim);
  border-radius: var(--radius-stamp);
  cursor: pointer;
  min-height: var(--tap-target);
}

.plan-tab__zoom-btn--active {
  color: var(--color-accent-primary);
  border-color: var(--color-accent-primary);
}

.plan-tab__inline-empty {
  margin: 0 12px;
  padding: 10px 12px;
  border: 1px dashed var(--color-rule);
  border-radius: var(--radius-paper);
  background: var(--color-surface);
  font-size: var(--text-sm);
  color: var(--color-ink-dim);
}

.plan-tab__days {
  padding: 0 12px;
}

.plan-tab__hour-empty {
  margin: 0 12px;
  padding: 24px 16px;
  border: 1px dashed var(--color-rule);
  border-radius: var(--radius-paper);
  background: var(--color-surface);
  text-align: center;
}

.plan-tab__hour-empty-title {
  margin: 0 0 4px;
  font-family: var(--font-display);
  font-size: var(--text-lg);
  color: var(--color-ink);
}

.plan-tab__hour-empty-hint {
  margin: 0 0 12px;
  font-size: var(--text-sm);
  color: var(--color-ink-dim);
}

.plan-tab__hour-empty-btn {
  min-height: var(--tap-target);
  padding: 8px 12px;
  border: 1px solid var(--color-accent-primary);
  border-radius: var(--radius-stamp);
  background: var(--color-surface);
  color: var(--color-accent-primary);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
}

.plan-tab__hour-empty-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
