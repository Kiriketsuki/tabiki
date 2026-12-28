<script setup lang="ts">
import { computed } from 'vue'
import type {
  DayConflict,
  MergePlan,
  MergeSide,
  OverlapEntry,
} from '@/domains/trip-data/types/import-types'
import { stopKey } from '@/domains/trip-data/composables/use-merge'
import type { StopRow } from '@/domains/trip-data/services/compare-stops'
import type { MovedStop } from '@/domains/trip-data/services/moved-stops'
import {
  dayName,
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
  moves: readonly MovedStop[]
  plan: MergePlan
  isTaken: (move: MovedStop) => boolean
  /** The two sides stand beside each other. A phone has them in one column. */
  isWide: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{ toggleItem: [side: MergeSide, id: string] }>()

const notes = computed(() => dayTexts(props.conflict))
const hasBoxes = computed(() => props.rows.some((row) => !row.isSame))

/** The moved stops of this day. The person decides about them above the days. */
const movedHere = computed(() =>
  props.moves.flatMap((move) => {
    const { yours, incoming, from, to } = move
    const { date } = props.conflict
    if (date !== from && date !== to) return []
    const isMoved = props.isTaken(move)
    const words = isMoved
      ? { [from]: `Moves to ${nameOf(to)}`, [to]: `Comes from ${nameOf(from)}` }
      : { [from]: 'Stays on this day', [to]: `Stays on ${nameOf(from)}` }
    return {
      // Each day shows its own version, because the time can be another one.
      item: date === from ? yours : incoming,
      isHere: (isMoved ? to : from) === date,
      text: words[date],
    }
  }),
)
const nameOf = (date: string): string => dayName(date, props.plan)

type MovedLine = (typeof movedHere.value)[number]
type Line = { readonly row: StopRow } | { readonly moved: MovedLine }

const timeOf = (line: Line): string => {
  const stop =
    'moved' in line ? line.moved.item : (line.row.yours ?? line.row.incoming)
  return stop?.time_start ?? '~'
}

/** A moved stop stands between the others by its time, as after the save. */
const lines = computed(() =>
  movedHere.value.reduce<readonly Line[]>(
    (all, moved) => {
      const line = { moved }
      const next = all.findIndex((other) => timeOf(other) > timeOf(line))
      const place = next < 0 ? all.length : next
      return [...all.slice(0, place), line, ...all.slice(place)]
    },
    props.rows.map((row) => ({ row })),
  ),
)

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
      <template v-for="line in lines">
        <div
          v-if="'moved' in line"
          :key="`moved-${line.moved.item.id}`"
          class="merge__same merge__moved"
          :data-here="line.moved.isHere"
        >
          <MergeStop :item="line.moved.item" :note="line.moved.text" />
        </div>
        <div
          v-else-if="line.row.isSame"
          :key="line.row.yours.id"
          class="merge__same"
        >
          <MergeStop :item="line.row.yours" note="The same in both" />
        </div>
        <template v-else>
          <div
            v-for="{ side, item, differences } in boxesOf(line.row)"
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

.merge__moved[data-here='false'] :deep(.merge-stop__name) {
  text-decoration: line-through;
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
