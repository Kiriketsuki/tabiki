<script setup lang="ts">
import type {
  DayConflict,
  MergeSide,
  OverlapEntry,
} from '@/domains/trip-data/types/import-types'
import { stopKey } from '@/domains/trip-data/composables/use-merge'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { Item } from '@/lib/trkip-format'
import MergeDayTitle from './MergeDayTitle.vue'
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
  <div class="merge">
    <MergeDayTitle :conflict="conflict" />

    <!-- The line tells the sides apart without a colour. -->
    <p class="merge__key">
      <span data-side="yours">Yours</span>
      <span data-side="incoming">From the file</span>
    </p>

    <div>
      <div
        v-for="sided in sortedItems()"
        :key="stopKey(sided.source, sided.item.id)"
        class="merge__stop"
        :data-side="sided.source"
      >
        <MergeItem
          :item="sided.item"
          :side="sided.source"
          :kept="
            selectionMap.get(stopKey(sided.source, sided.item.id)) === 'keep'
          "
          @toggle="emit('toggleItem', sided.source, sided.item.id)"
        />
      </div>
    </div>

    <OverlapWarning :overlaps="overlaps" />
  </div>
</template>

<style scoped>
.merge {
  display: grid;
  gap: var(--paper-gap);
}

.merge__key {
  display: flex;
  gap: var(--paper-section);
  font: var(--paper-small);
}

.merge [data-side] {
  padding-inline-start: var(--paper-gap);
  border-inline-start: var(--paper-frame);
  border-color: var(--paper-ink);
}

.merge [data-side='incoming'] {
  border-inline-start: var(--paper-fold);
  border-color: var(--paper-ink);
}

.merge__stop[data-side='incoming'] {
  margin-inline-start: var(--paper-section);
}
</style>
