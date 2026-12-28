<script setup lang="ts">
import { computed } from 'vue'
import type { PersistedItem } from '../models/persisted'

const props = withDefaults(
  defineProps<{
    items: ReadonlyArray<PersistedItem>
    dayLabel?: string
  }>(),
  { dayLabel: '' },
)

/** All days share these hours, so a person can compare one day with another. */
const FIRST_HOUR = 6
const LAST_HOUR = 24
const HOURS = [6, 9, 12, 15, 18, 21]
/** A stop without an end still needs a mark that a person sees. */
const SHORTEST_HOURS = 0.25

const share = (hour: number) =>
  ((hour - FIRST_HOUR) / (LAST_HOUR - FIRST_HOUR)) * 100
const inDay = (hour: number) => Math.min(LAST_HOUR, Math.max(FIRST_HOUR, hour))

function hourOf(time?: string): number | null {
  const [, hours, minutes] = /^(\d{1,2}):(\d{2})$/.exec(time ?? '') ?? []
  return hours === undefined ? null : Number(hours) + Number(minutes) / 60
}

const stops = computed(() =>
  props.items.flatMap((item) => {
    const start = hourOf(item.time_start)
    if (start === null) return []
    const planned = hourOf(item.time_end) ?? start + (item.duration ?? 0) / 60
    // A stop can end after midnight, and this day ends there.
    const end = planned < start ? LAST_HOUR : planned
    const from = Math.min(inDay(start), LAST_HOUR - SHORTEST_HOURS)
    const to = Math.max(from + SHORTEST_HOURS, inDay(end))
    return [{ id: item.id, left: share(from), width: share(to) - share(from) }]
  }),
)

const hourText = (hour: number) => String(hour).padStart(2, '0')
</script>

<template>
  <span
    class="day-hours"
    role="img"
    :aria-label="dayLabel ? `Times of ${dayLabel}` : 'Times of the day'"
  >
    <span
      v-for="stop in stops"
      :key="stop.id"
      class="day-hours__stop"
      :style="{
        insetInlineStart: `${stop.left}%`,
        width: `${stop.width}%`,
      }"
    />
    <span
      v-for="hour in HOURS"
      :key="hour"
      class="day-hours__hour"
      :style="{ insetInlineStart: `${share(hour)}%` }"
    >
      {{ hourText(hour) }}
    </span>
  </span>
</template>

<style scoped>
.day-hours {
  display: block;
  position: relative;
  height: calc(2 * var(--paper-margin) + var(--paper-unit));
  color: var(--paper-quiet);
  font: var(--paper-small);
}

/* The line of the hours runs through the middle of the stops. */
.day-hours::before {
  content: '';
  position: absolute;
  inset-inline: 0;
  inset-block-start: calc(1.5 * var(--paper-unit));
  border-block-start: var(--paper-line);
}

.day-hours__stop {
  position: absolute;
  inset-block-start: 0;
  height: calc(3 * var(--paper-unit));
  background: var(--paper-pen);
  border-inline-end: var(--paper-line);
  border-color: var(--paper-bg);
}

.day-hours__hour {
  position: absolute;
  inset-block-end: 0;
}
</style>
