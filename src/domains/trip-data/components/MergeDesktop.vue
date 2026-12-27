<script setup lang="ts">
import type {
  DayConflict,
  MergeSide,
  OverlapEntry,
} from '@/domains/trip-data/types/import-types'
import { stopKey } from '@/domains/trip-data/composables/use-merge'
import MergeDayTitle from './MergeDayTitle.vue'
import MergeItem from './MergeItem.vue'
import OverlapWarning from './OverlapWarning.vue'

interface Props {
  conflict: DayConflict
  selectionMap: Map<string, 'keep' | 'discard'>
  overlaps: OverlapEntry[]
}

defineProps<Props>()
const emit = defineEmits<{ toggleItem: [side: MergeSide, id: string] }>()
</script>

<template>
  <div class="merge">
    <MergeDayTitle :conflict="conflict" />

    <div class="merge__sides">
      <div>
        <h3>Your trip</h3>
        <MergeItem
          v-for="item in conflict.existingItems"
          :key="item.id"
          :item="item"
          side="yours"
          :kept="selectionMap.get(stopKey('yours', item.id)) === 'keep'"
          @toggle="emit('toggleItem', 'yours', item.id)"
        />
        <p v-if="conflict.existingItems.length === 0">No stops</p>
      </div>
      <div>
        <h3>From the file</h3>
        <MergeItem
          v-for="item in conflict.incomingItems"
          :key="item.id"
          :item="item"
          side="incoming"
          :kept="selectionMap.get(stopKey('incoming', item.id)) === 'keep'"
          @toggle="emit('toggleItem', 'incoming', item.id)"
        />
        <p v-if="conflict.incomingItems.length === 0">No stops</p>
      </div>
    </div>

    <OverlapWarning :overlaps="overlaps" />
  </div>
</template>

<style scoped>
.merge {
  display: grid;
  gap: var(--paper-margin);
}

.merge__sides {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--paper-section);
}

.merge h3 {
  color: inherit;
  font: var(--paper-text);
  font-weight: 700;
}

.merge__sides p {
  color: var(--paper-quiet);
}
</style>
