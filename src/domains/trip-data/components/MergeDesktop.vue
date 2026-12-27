<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import type {
  DayConflict,
  MergeSide,
  OverlapEntry,
} from '@/domains/trip-data/types/import-types'
import { stopKey } from '@/domains/trip-data/composables/use-merge'
import MergeItem from './MergeItem.vue'
import OverlapWarning from './OverlapWarning.vue'

interface Props {
  conflict: DayConflict
  selectionMap: Map<string, 'keep' | 'discard'>
  overlaps: OverlapEntry[]
}

const props = defineProps<Props>()
const emit = defineEmits<{ toggleItem: [side: MergeSide, id: string] }>()

function formatDate(date: string): string {
  const d = new Date(date + 'T00:00:00')
  return d.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })
}
</script>

<template>
  <div class="flex flex-col gap-[var(--space-4)]">
    <!-- Day header -->
    <div
      class="text-[length:var(--text-base)] font-semibold text-[var(--color-ink)]"
      :style="{ fontFamily: 'var(--font-display)' }"
    >
      Day {{ props.conflict.existingDay.day_number }} ·
      {{ formatDate(props.conflict.date) }}
    </div>

    <!-- Two-column layout -->
    <div class="grid grid-cols-2 gap-[var(--space-4)]">
      <!-- Yours column -->
      <div class="flex flex-col gap-[var(--space-2)]">
        <div
          class="mb-[var(--space-1)] text-[length:var(--text-sm)] font-semibold"
          style="color: var(--color-accent-info); font-family: var(--font-body)"
        >
          Your trip
        </div>
        <MergeItem
          v-for="item in props.conflict.existingItems"
          :key="item.id"
          :item="item"
          side="yours"
          :kept="props.selectionMap.get(stopKey('yours', item.id)) === 'keep'"
          @toggle="emit('toggleItem', 'yours', item.id)"
        />
        <div
          v-if="props.conflict.existingItems.length === 0"
          class="text-[length:var(--text-sm)] text-[var(--color-ink-dim)] italic"
          :style="{ fontFamily: 'var(--font-body)' }"
        >
          <FieldIcon name="empty" /> No stops
        </div>
      </div>

      <!-- Incoming column -->
      <div class="flex flex-col gap-[var(--space-2)]">
        <div
          class="mb-[var(--space-1)] text-[length:var(--text-sm)] font-semibold"
          style="
            color: var(--color-accent-decorative);
            font-family: var(--font-body);
          "
        >
          From the file
        </div>
        <MergeItem
          v-for="item in props.conflict.incomingItems"
          :key="item.id"
          :item="item"
          side="incoming"
          :kept="
            props.selectionMap.get(stopKey('incoming', item.id)) === 'keep'
          "
          @toggle="emit('toggleItem', 'incoming', item.id)"
        />
        <div
          v-if="props.conflict.incomingItems.length === 0"
          class="text-[length:var(--text-sm)] text-[var(--color-ink-dim)] italic"
          :style="{ fontFamily: 'var(--font-body)' }"
        >
          <FieldIcon name="empty" /> No stops
        </div>
      </div>
    </div>

    <!-- Overlap warning spans both columns -->
    <OverlapWarning :overlaps="props.overlaps" />
  </div>
</template>
