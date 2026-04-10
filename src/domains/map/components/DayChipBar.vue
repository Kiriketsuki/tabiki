<script setup lang="ts">
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { getDayColourPair } from '@/domains/map/utils/day-colours'

defineProps<{
  readonly days: readonly PersistedDay[]
  readonly activeDayId: string | null
}>()

const emit = defineEmits<{
  (event: 'select-day', dayId: string | null): void
}>()

function dayLabel(day: PersistedDay): string {
  return day.title
    ? `Day ${day.day_number} · ${day.title}`
    : `Day ${day.day_number}`
}

function dayChipStyle(
  day: PersistedDay,
  active: boolean,
): Record<string, string> {
  const [solid, soft] = getDayColourPair(day.day_number - 1)
  return active
    ? {
        backgroundColor: solid,
        color: '#ffffff',
        borderColor: solid,
      }
    : {
        backgroundColor: soft,
        color: '#e2e8f0',
        borderColor: `${solid}55`,
      }
}
</script>

<template>
  <div
    class="flex flex-wrap gap-2 rounded-[1.4rem] border border-white/10 bg-slate-950/72 p-3 shadow-xl backdrop-blur"
    role="toolbar"
    aria-label="Select visible trip day"
  >
    <button
      type="button"
      class="rounded-full border px-4 py-2 text-sm font-semibold transition-transform duration-150 hover:-translate-y-0.5"
      :class="
        activeDayId === null
          ? 'border-sky-200 bg-sky-400 text-slate-950'
          : 'border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10'
      "
      :aria-pressed="activeDayId === null"
      data-testid="day-chip-all"
      @click="emit('select-day', null)"
    >
      All
    </button>

    <button
      v-for="day in days"
      :key="day.id"
      type="button"
      class="rounded-full border px-4 py-2 text-sm font-semibold transition-transform duration-150 hover:-translate-y-0.5"
      :style="dayChipStyle(day, activeDayId === day.id)"
      :aria-pressed="activeDayId === day.id"
      :data-testid="`day-chip-${day.id}`"
      @click="emit('select-day', day.id)"
    >
      {{ dayLabel(day) }}
    </button>
  </div>
</template>
