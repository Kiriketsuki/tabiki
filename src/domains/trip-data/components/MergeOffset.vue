<script setup lang="ts">
import type {
  DayConflict,
  MergeSide,
  OverlapEntry,
} from '@/domains/trip-data/types/import-types'
import { stopKey } from '@/domains/trip-data/composables/use-merge'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { Item } from '@/lib/trkip-format'
import MergeItem from './MergeItem.vue'
import OverlapWarning from './OverlapWarning.vue'

interface Props {
  conflict: DayConflict
  selectionMap: Map<string, 'keep' | 'discard'>
  overlaps: OverlapEntry[]
}

type SidedItem =
  | { source: 'yours'; item: PersistedItem; time: string | null }
  | { source: 'incoming'; item: Item; time: string | null }

const props = defineProps<Props>()
const emit = defineEmits<{ toggleItem: [side: MergeSide, id: string] }>()

function formatDate(date: string): string {
  const d = new Date(date + 'T00:00:00')
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

function sortedItems(): SidedItem[] {
  const yours: SidedItem[] = props.conflict.existingItems.map((item) => ({
    source: 'yours',
    item,
    time: item.time_start ?? null,
  }))
  const incoming: SidedItem[] = props.conflict.incomingItems.map((item) => ({
    source: 'incoming',
    item,
    time: item.time_start ?? null,
  }))

  const all = [...yours, ...incoming]
  return all.sort((a, b) => {
    if (!a.time && !b.time) return 0
    if (!a.time) return 1
    if (!b.time) return -1
    return a.time.localeCompare(b.time)
  })
}
</script>

<template>
  <div class="flex flex-col gap-[var(--space-3)]">
    <!-- Day header -->
    <div
      class="text-[length:var(--text-sm)] font-semibold text-[var(--color-ink)]"
      :style="{ fontFamily: 'var(--font-display)' }"
    >
      Day {{ props.conflict.existingDay.day_number }} ·
      {{ formatDate(props.conflict.date) }}
    </div>

    <!-- Legend -->
    <div
      class="flex items-center gap-[var(--space-3)] text-[length:var(--text-xs)]"
      :style="{ fontFamily: 'var(--font-body)' }"
    >
      <span class="flex items-center gap-[var(--space-1)]">
        <span
          class="inline-block w-3 rounded-full border-l-2"
          style="border-color: var(--color-accent-info)"
          aria-hidden="true"
        />
        <span style="color: var(--color-accent-info)">Yours</span>
      </span>
      <span class="flex items-center gap-[var(--space-1)]">
        <span
          class="inline-block w-3 rounded-full border-l-2"
          style="border-color: var(--color-accent-decorative)"
          aria-hidden="true"
        />
        <span style="color: var(--color-accent-decorative)">From the file</span>
      </span>
    </div>

    <!-- Interleaved items with offset indentation -->
    <div class="flex flex-col gap-[var(--space-2)]">
      <div
        v-for="sided in sortedItems()"
        :key="stopKey(sided.source, sided.item.id)"
        :style="{
          marginLeft:
            sided.source === 'yours' ? 'var(--space-4)' : 'var(--space-8)',
          borderLeft:
            sided.source === 'yours'
              ? '3px solid color-mix(in oklch, var(--color-accent-info) 60%, transparent)'
              : '3px solid color-mix(in oklch, var(--color-accent-decorative) 60%, transparent)',
          paddingLeft: 'var(--space-2)',
        }"
      >
        <MergeItem
          :item="sided.item"
          :side="sided.source"
          :kept="
            props.selectionMap.get(stopKey(sided.source, sided.item.id)) ===
            'keep'
          "
          @toggle="emit('toggleItem', sided.source, sided.item.id)"
        />
      </div>
    </div>

    <OverlapWarning :overlaps="props.overlaps" />
  </div>
</template>
