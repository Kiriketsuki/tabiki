<script setup lang="ts">
import type { Item, ItemType } from '@/lib/trkip-format'

interface Props {
  item: Item
  heightPercent: number
  hasWarning?: boolean
}

defineProps<Props>()

const TYPE_COLORS: Record<ItemType, { bg: string; border: string }> = {
  activity: {
    bg: 'oklch(0.6 0.15 250 / 0.15)',
    border: 'oklch(0.55 0.15 250)',
  },
  meal: { bg: 'oklch(0.7 0.15 55 / 0.15)', border: 'oklch(0.6 0.15 55)' },
  transport: {
    bg: 'oklch(0.55 0.12 145 / 0.15)',
    border: 'oklch(0.5 0.12 145)',
  },
  stay: { bg: 'oklch(0.55 0.12 310 / 0.15)', border: 'oklch(0.5 0.12 310)' },
  shopping: {
    bg: 'oklch(0.65 0.14 350 / 0.15)',
    border: 'oklch(0.55 0.14 350)',
  },
  rest: { bg: 'oklch(0.6 0.02 75 / 0.15)', border: 'oklch(0.5 0.02 75)' },
}

function typeColors(type: ItemType) {
  return TYPE_COLORS[type] ?? TYPE_COLORS.rest
}

function timeRange(item: Item): string {
  if (item.time_start && item.time_end)
    return `${item.time_start}–${item.time_end}`
  if (item.time_start) return item.time_start
  return ''
}
</script>

<template>
  <div
    class="relative min-h-[32px] rounded-[var(--radius-paper)] px-[var(--space-2)] py-[var(--space-1)] overflow-hidden"
    :style="{
      height: `${heightPercent}%`,
      background: typeColors(item.type).bg,
      borderLeft: `3px solid ${typeColors(item.type).border}`,
      outline: hasWarning ? '2px solid var(--color-accent-danger)' : undefined,
    }"
  >
    <div
      class="truncate text-[length:var(--text-sm)] text-[var(--color-ink)] font-medium"
      :style="{ fontFamily: 'var(--font-body)' }"
    >
      {{ item.name }}
    </div>
    <div class="flex items-center gap-[var(--space-2)]">
      <span
        v-if="timeRange(item)"
        class="text-[length:var(--text-xs)] text-[var(--color-ink-dim)]"
        :style="{ fontFamily: 'var(--font-mono)' }"
      >
        {{ timeRange(item) }}
      </span>
      <span
        v-if="item.category"
        class="rounded-[var(--radius-full)] px-[var(--space-1)] py-px text-[length:var(--text-xs)] text-[var(--color-ink-dim)]"
        :style="{
          fontFamily: 'var(--font-body)',
          background: typeColors(item.type).bg,
          border: `1px solid ${typeColors(item.type).border}`,
        }"
      >
        {{ item.category }}
      </span>
    </div>
  </div>
</template>
