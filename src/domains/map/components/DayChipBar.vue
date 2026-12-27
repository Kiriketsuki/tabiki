<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { getDayColourPair } from '@/domains/map/utils/day-colours'

defineProps<{
  readonly days: readonly PersistedDay[]
  readonly activeDayId: string | null
}>()

const emit = defineEmits<{
  (event: 'select-day', dayId: string | null): void
}>()

const bar = useTemplateRef<HTMLElement>('bar')

// The chosen day can lie outside a narrow screen.
function showChosenDay(): void {
  const chosen = bar.value?.querySelector<HTMLElement>('[aria-pressed="true"]')
  if (!bar.value || !chosen) return
  const space = bar.value.clientWidth - chosen.offsetWidth
  bar.value.scrollLeft = chosen.offsetLeft - bar.value.offsetLeft - space / 2
}

// On a slow phone, the font comes later and makes each day wider.
onMounted(() => {
  showChosenDay()
  void document.fonts?.ready.then(showChosenDay)
})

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
        color: 'var(--color-ink)',
        borderColor: 'var(--color-edge)',
      }
}
</script>

<template>
  <div
    ref="bar"
    class="flex min-w-0 gap-2 overflow-x-auto border p-2 shadow-[var(--shadow-md)]"
    style="
      border-radius: var(--radius-card);
      border-color: var(--color-border);
      background-color: var(--color-surface);
    "
    role="toolbar"
    aria-label="Show the stops of one day"
  >
    <button
      type="button"
      class="min-h-11 shrink-0 rounded-[var(--radius-pill)] border px-4 py-2 text-sm font-semibold transition-colors"
      :class="
        activeDayId === null
          ? 'bg-[color:var(--color-accent-primary)] text-[color:var(--color-surface)] border-[color:var(--color-accent-primary)]'
          : 'border-[color:var(--color-edge)] bg-[color:var(--color-surface)] text-[color:var(--color-ink)] hover:bg-[color:var(--color-bg)]'
      "
      style="font-family: var(--font-body)"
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
      class="min-h-11 shrink-0 rounded-[var(--radius-pill)] border px-4 py-2 text-sm font-semibold transition-colors"
      style="font-family: var(--font-body)"
      :style="dayChipStyle(day, activeDayId === day.id)"
      :aria-pressed="activeDayId === day.id"
      :data-testid="`day-chip-${day.id}`"
      @click="emit('select-day', day.id)"
    >
      {{ dayLabel(day) }}
    </button>
  </div>
</template>
