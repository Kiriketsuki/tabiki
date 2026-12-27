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
  | { source: 'yours'; item: PersistedItem }
  | { source: 'incoming'; item: Item }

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

function interleaved(): SidedItem[] {
  const yours = props.conflict.existingItems.map(
    (item): SidedItem => ({ source: 'yours', item }),
  )
  const incoming = props.conflict.incomingItems.map(
    (item): SidedItem => ({ source: 'incoming', item }),
  )
  const result: SidedItem[] = []
  const max = Math.max(yours.length, incoming.length)
  for (let i = 0; i < max; i++) {
    if (i < yours.length) result.push(yours[i])
    if (i < incoming.length) result.push(incoming[i])
  }
  return result
}
</script>

<template>
  <div class="flex flex-col gap-[var(--space-4)]">
    <!-- Day header -->
    <div
      class="text-[length:var(--text-sm)] font-semibold text-[var(--color-ink)]"
      :style="{ fontFamily: 'var(--font-display)' }"
    >
      Day {{ props.conflict.existingDay.day_number }} ·
      {{ formatDate(props.conflict.date) }}
    </div>

    <!-- Column headers -->
    <div class="grid grid-cols-2 gap-0">
      <div
        class="text-[length:var(--text-xs)] font-semibold text-center"
        style="color: var(--color-accent-info); font-family: var(--font-body)"
      >
        Your trip
      </div>
      <div
        class="text-[length:var(--text-xs)] font-semibold text-center"
        style="
          color: var(--color-accent-decorative);
          font-family: var(--font-body);
        "
      >
        From the file
      </div>
    </div>

    <!-- Spine layout -->
    <div class="relative">
      <!-- Central spine -->
      <div
        class="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2"
        style="background: var(--color-border)"
        aria-hidden="true"
      />

      <!-- Items branching left/right -->
      <div class="flex flex-col gap-[var(--space-2)]">
        <div
          v-for="sided in interleaved()"
          :key="stopKey(sided.source, sided.item.id)"
          class="w-[calc(50%-var(--space-3))]"
          :class="sided.source === 'yours' ? 'self-start' : 'self-end'"
        >
          <div
            class="overflow-hidden"
            :style="{
              borderLeft:
                sided.source === 'yours'
                  ? '3px solid color-mix(in oklch, var(--color-accent-info) 60%, transparent)'
                  : 'none',
              borderRight:
                sided.source === 'incoming'
                  ? '3px solid color-mix(in oklch, var(--color-accent-decorative) 60%, transparent)'
                  : 'none',
              paddingLeft: sided.source === 'yours' ? 'var(--space-2)' : '0',
              paddingRight:
                sided.source === 'incoming' ? 'var(--space-2)' : '0',
            }"
            :title="sided.item.name"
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
      </div>
    </div>

    <OverlapWarning :overlaps="props.overlaps" />
  </div>
</template>
