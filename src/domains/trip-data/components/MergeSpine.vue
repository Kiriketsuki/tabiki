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
  | { source: 'yours'; item: PersistedItem }
  | { source: 'incoming'; item: Item }

const props = defineProps<Props>()
const emit = defineEmits<{ toggleItem: [side: MergeSide, id: string] }>()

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
  <div class="merge">
    <MergeDayTitle :conflict="conflict" />

    <div class="merge__names">
      <span>Your trip</span>
      <span>From the file</span>
    </div>

    <div class="merge__spine">
      <div
        v-for="sided in interleaved()"
        :key="stopKey(sided.source, sided.item.id)"
        :data-side="sided.source"
        :title="sided.item.name"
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

.merge__names,
.merge__spine {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 var(--paper-section);
}

.merge__names {
  font-weight: 700;
}

.merge__spine > [data-side='yours'] {
  grid-column: 1;
}

.merge__spine > [data-side='incoming'] {
  grid-column: 2;
}
</style>
