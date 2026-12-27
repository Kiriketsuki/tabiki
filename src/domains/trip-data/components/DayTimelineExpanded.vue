<script setup lang="ts">
import { computed } from 'vue'
import type { Day, Item } from '@/lib/trkip-format'
import TimeBlock from './TimeBlock.vue'
import FreeTimeGap from './FreeTimeGap.vue'

interface Props {
  day: Day
  warningItemIds?: string[]
}

const props = defineProps<Props>()

const DEFAULT_MINUTES = 60

function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function itemDuration(item: Item): number {
  if (typeof item.duration === 'number' && item.duration > 0)
    return item.duration
  return DEFAULT_MINUTES
}

const sortedItems = computed(() =>
  [...props.day.items].sort((a, b) =>
    a.time_start && b.time_start
      ? timeToMinutes(a.time_start) - timeToMinutes(b.time_start)
      : 0,
  ),
)

interface Row {
  readonly item: Item
  readonly hasWarning: boolean
  /** The free time before this stop. */
  readonly gap?: { readonly start: string; readonly minutes: number }
}

const rows = computed<readonly Row[]>(() => {
  const warnings = new Set(props.warningItemIds)
  let end: number | undefined
  return sortedItems.value.map((item) => {
    const start = item.time_start ? timeToMinutes(item.time_start) : end
    const gap =
      end !== undefined && start !== undefined && start > end
        ? { start: minutesToTime(end), minutes: start - end }
        : undefined
    if (item.time_end) end = timeToMinutes(item.time_end)
    else if (start !== undefined) end = start + itemDuration(item)
    return { item, gap, hasWarning: warnings.has(item.id) }
  })
})
</script>

<template>
  <ol class="open-day">
    <template v-for="{ item, gap, hasWarning } in rows" :key="item.id">
      <FreeTimeGap
        v-if="gap"
        :start-time="gap.start"
        :duration-minutes="gap.minutes"
      />
      <TimeBlock :item="item" :has-warning="hasWarning" />
    </template>
  </ol>
</template>

<style scoped>
.open-day {
  padding-block-end: var(--paper-margin);
}
</style>
