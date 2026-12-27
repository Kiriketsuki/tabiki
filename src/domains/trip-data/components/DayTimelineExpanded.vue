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
const emit = defineEmits<{ collapse: [] }>()

// ── time helpers ──────────────────────────────────────────────────────────────

function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

function itemDuration(item: Item): number {
  if (typeof item.duration === 'number' && item.duration > 0)
    return item.duration
  if (item.time_start && item.time_end) {
    const diff = timeToMinutes(item.time_end) - timeToMinutes(item.time_start)
    if (diff > 0) return diff
  }
  return 60
}

// ── sorted items + timeline span ─────────────────────────────────────────────

const sortedItems = computed(() =>
  [...props.day.items].sort((a, b) => {
    if (a.time_start && b.time_start)
      return timeToMinutes(a.time_start) - timeToMinutes(b.time_start)
    return 0
  }),
)

const totalDayMinutes = computed(() => {
  const items = sortedItems.value
  if (items.length === 0) return 480 // default 8h

  const withTimes = items.filter((i) => i.time_start)
  if (withTimes.length === 0) {
    return items.reduce((sum, i) => sum + itemDuration(i), 0) || 480
  }

  const earliest = Math.min(
    ...withTimes.map((i) => timeToMinutes(i.time_start!)),
  )
  const latest = Math.max(
    ...items.map((i) => {
      if (i.time_end) return timeToMinutes(i.time_end)
      if (i.time_start) return timeToMinutes(i.time_start) + itemDuration(i)
      return earliest + itemDuration(i)
    }),
  )
  return Math.max(latest - earliest, 1)
})

const dayStartMinutes = computed(() => {
  const withTimes = sortedItems.value.filter((i) => i.time_start)
  if (withTimes.length === 0) return 0
  return Math.min(...withTimes.map((i) => timeToMinutes(i.time_start!)))
})

// ── build blocks (items + free-time gaps) ─────────────────────────────────────

interface ItemBlock {
  kind: 'item'
  item: Item
  heightPercent: number
  hasWarning: boolean
}

interface GapBlock {
  kind: 'gap'
  startTime: string
  endTime: string
  durationMinutes: number
  heightPercent: number
}

type Block = ItemBlock | GapBlock

function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

const blocks = computed<Block[]>(() => {
  const result: Block[] = []
  const items = sortedItems.value
  const total = totalDayMinutes.value
  const dayStart = dayStartMinutes.value
  const warnSet = new Set(props.warningItemIds ?? [])

  let cursor = dayStart

  for (const item of items) {
    const itemStart = item.time_start ? timeToMinutes(item.time_start) : cursor
    const dur = itemDuration(item)
    const itemEnd = item.time_end
      ? timeToMinutes(item.time_end)
      : itemStart + dur

    // gap before this item
    if (itemStart > cursor) {
      const gapMin = itemStart - cursor
      result.push({
        kind: 'gap',
        startTime: minutesToTime(cursor),
        endTime: minutesToTime(itemStart),
        durationMinutes: gapMin,
        heightPercent: (gapMin / total) * 100,
      })
    }

    result.push({
      kind: 'item',
      item,
      heightPercent: Math.max((dur / total) * 100, 3), // floor at 3% for visibility
      hasWarning: warnSet.has(item.id),
    })

    cursor = itemEnd
  }

  return result
})

// ── hour labels for gutter ────────────────────────────────────────────────────

const hourLabels = computed(() => {
  const start = Math.floor(dayStartMinutes.value / 60)
  const end = Math.ceil((dayStartMinutes.value + totalDayMinutes.value) / 60)
  return Array.from({ length: end - start + 1 }, (_, i) => start + i)
})

const formattedDate = computed(() => {
  if (!props.day.date) return `Day ${props.day.day_number}`
  const d = new Date(props.day.date + 'T00:00:00')
  return d.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
})

const title = computed(() => props.day.title ?? `Day ${props.day.day_number}`)
</script>

<template>
  <div
    class="rounded-[var(--radius-card)] bg-[var(--color-surface)] shadow-[var(--shadow-sm)] overflow-hidden border border-[var(--color-border)]"
  >
    <!-- Header -->
    <button
      class="flex w-full cursor-pointer items-center justify-between gap-[var(--space-3)] border-b border-[var(--color-border)] px-[var(--space-4)] py-[var(--space-3)] text-left hover:bg-[color-mix(in_oklch,var(--color-accent-primary)_5%,transparent)] transition-colors"
      @click="emit('collapse')"
    >
      <span class="sr-only">Close</span>
      <div>
        <div
          class="text-[length:var(--text-lg)] text-[var(--color-ink)]"
          :style="{ fontFamily: 'var(--font-display)' }"
        >
          {{ title }}
        </div>
        <div
          class="text-[length:var(--text-sm)] text-[var(--color-ink-dim)]"
          :style="{ fontFamily: 'var(--font-body)' }"
        >
          {{ formattedDate }}
        </div>
      </div>
      <span class="shrink-0 text-[var(--color-ink-dim)]" aria-hidden="true"
        >∧</span
      >
    </button>

    <!-- Timeline body -->
    <div
      class="flex gap-[var(--space-2)] overflow-y-auto p-[var(--space-3)]"
      style="max-height: 600px"
    >
      <!-- Hour gutter -->
      <div
        class="relative shrink-0 select-none"
        style="width: 36px"
        :style="{ height: `${totalDayMinutes}px` }"
        aria-hidden="true"
      >
        <div
          v-for="hour in hourLabels"
          :key="hour"
          class="absolute text-[length:var(--text-xs)] text-[var(--color-ink-dim)]"
          :style="{
            fontFamily: 'var(--font-mono)',
            top: `${((hour * 60 - dayStartMinutes) / totalDayMinutes) * 100}%`,
          }"
        >
          {{ String(hour % 24).padStart(2, '0') }}
        </div>
      </div>

      <!-- Blocks -->
      <div
        class="relative flex min-w-0 flex-1 flex-col"
        :style="{ minHeight: `${totalDayMinutes}px` }"
      >
        <template v-for="(block, i) in blocks" :key="i">
          <TimeBlock
            v-if="block.kind === 'item'"
            :item="block.item"
            :height-percent="block.heightPercent"
            :has-warning="block.hasWarning"
          />
          <FreeTimeGap
            v-else
            :start-time="block.startTime"
            :end-time="block.endTime"
            :duration-minutes="block.durationMinutes"
            :height-percent="block.heightPercent"
          />
        </template>
      </div>
    </div>
  </div>
</template>
