<script setup lang="ts">
import { computed } from 'vue'
import type {
  DayConflict,
  MergeSide,
  OverlapEntry,
} from '@/domains/trip-data/types/import-types'
import { stopKey } from '@/domains/trip-data/composables/use-merge'
import type { StopRow } from '@/domains/trip-data/services/compare-stops'
import {
  dayTexts,
  differenceTexts,
} from '@/domains/trip-data/services/merge-words'
import MergeDayTitle from './MergeDayTitle.vue'
import MergeItem from './MergeItem.vue'
import MergeStop from './MergeStop.vue'
import OverlapWarning from './OverlapWarning.vue'

interface Props {
  conflict: DayConflict
  rows: readonly StopRow[]
  selectionMap: ReadonlyMap<string, 'keep' | 'discard'>
  overlaps: OverlapEntry[]
  /** The two sides stand beside each other. A phone has them in one column. */
  isWide: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{ toggleItem: [side: MergeSide, id: string] }>()

const notes = computed(() => dayTexts(props.conflict))
const hasBoxes = computed(() => props.rows.some((row) => !row.isSame))

/** One box for each side of a stop that is different. */
const boxesOf = ({ yours, incoming }: StopRow) => [
  ...(yours
    ? [
        {
          side: 'yours' as const,
          item: yours,
          differences: differenceTexts(yours, incoming),
        },
      ]
    : []),
  ...(incoming
    ? [
        {
          side: 'incoming' as const,
          item: incoming,
          differences: differenceTexts(incoming, yours),
        },
      ]
    : []),
]
</script>

<template>
  <div class="merge" :class="{ 'merge--wide': isWide }">
    <MergeDayTitle :conflict="conflict" />
    <p v-for="note in notes" :key="note">{{ note }}</p>

    <!-- The line tells the sides apart without a colour. -->
    <p v-if="hasBoxes" class="merge__key">
      <span data-side="yours">{{ isWide ? 'Your trip' : 'Yours' }}</span>
      <span data-side="incoming">From the file</span>
    </p>

    <div class="merge__stops">
      <template v-for="row in rows">
        <div v-if="row.isSame" :key="row.yours.id" class="merge__same">
          <MergeStop :item="row.yours" />
        </div>
        <template v-else>
          <div
            v-for="{ side, item, differences } in boxesOf(row)"
            :key="stopKey(side, item.id)"
            class="merge__stop"
            :data-side="side"
          >
            <MergeItem
              :item="item"
              :side="side"
              :differences="differences"
              :kept="selectionMap.get(stopKey(side, item.id)) === 'keep'"
              @toggle="emit('toggleItem', side, item.id)"
            />
          </div>
        </template>
      </template>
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

/* The words stand in one line with the words beside a box. */
.merge__same {
  padding-block: var(--paper-gap);
  border-block-end: var(--paper-line);
  color: var(--paper-quiet);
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

.merge--wide .merge__key,
.merge--wide .merge__stops {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 var(--paper-section);
}

.merge--wide .merge__key {
  font: var(--paper-text);
  font-weight: 700;
}

.merge--wide [data-side] {
  margin-inline-start: 0;
  padding-inline-start: 0;
  border-inline-start: 0;
}

.merge--wide [data-side='yours'] {
  grid-column: 1;
}

.merge--wide [data-side='incoming'] {
  grid-column: 2;
}

.merge--wide .merge__same {
  grid-column: 1 / -1;
}
</style>
