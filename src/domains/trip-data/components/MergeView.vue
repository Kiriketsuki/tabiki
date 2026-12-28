<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import { ref, onMounted, onUnmounted } from 'vue'
import type {
  MergePlan,
  DayChoice,
} from '@/domains/trip-data/types/import-types'
import { useMerge } from '@/domains/trip-data/composables/use-merge'
import QuickActions from './QuickActions.vue'
import { countText } from '@/domains/trip-data/services/merge-words'
import MergeDay from './MergeDay.vue'
import MergeMoves from './MergeMoves.vue'

interface Props {
  mergePlan: MergePlan
}

const props = defineProps<Props>()
const emit = defineEmits<{
  apply: [choices: Map<string, DayChoice>, moves: ReadonlyMap<string, boolean>]
}>()

const {
  selectionMap,
  activeDayIndex,
  activeConflict,
  activeRows,
  stopCounts,
  moves,
  moveDecisions,
  isTaken,
  decideMove,
  conflictCount,
  emptyDayIndex,
  initFromPlan,
  toggleItem,
  keepYours,
  takeIncoming,
  keepBoth,
  resetSelections,
  nextDay,
  prevDay,
  getOverlaps,
  buildChoices,
} = useMerge()

/** From this width on, the two sides stand beside each other. */
const TWO_SIDES_WIDTH = 500
const isWide = ref(window.innerWidth >= TWO_SIDES_WIDTH)

function handleResize(): void {
  isWide.value = window.innerWidth >= TWO_SIDES_WIDTH
}

onMounted(() => {
  initFromPlan(props.mergePlan)
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
})

function handleApply(): void {
  if (emptyDayIndex.value !== -1) {
    activeDayIndex.value = emptyDayIndex.value
    return
  }
  emit('apply', buildChoices(), moveDecisions.value)
}
</script>

<template>
  <div class="merge-view">
    <p v-if="conflictCount > 0 || moves.length > 0" class="merge-view__count">
      {{ countText(stopCounts.same, stopCounts.different, stopCounts.moved) }}
    </p>
    <MergeMoves
      v-if="moves.length > 0"
      :moves="moves"
      :plan="mergePlan"
      :is-taken="isTaken"
      @decide="decideMove"
    />
    <div v-if="conflictCount > 0" class="merge-view__pager">
      <PaperButton
        :disabled="activeDayIndex === 0"
        aria-label="Day before"
        @click="prevDay"
      >
        <FieldIcon name="back" />
      </PaperButton>
      <strong
        >Day {{ activeDayIndex + 1 }} of {{ conflictCount }} to compare</strong
      >
      <PaperButton
        :disabled="activeDayIndex >= conflictCount - 1"
        aria-label="Next day"
        @click="nextDay"
      >
        <FieldIcon name="next" />
      </PaperButton>
    </div>

    <MergeDay
      v-if="activeConflict"
      :conflict="activeConflict"
      :rows="activeRows"
      :moves="moves"
      :plan="mergePlan"
      :is-taken="isTaken"
      :selection-map="selectionMap"
      :overlaps="getOverlaps()"
      :is-wide="isWide"
      @toggle-item="toggleItem"
    />
    <p v-else-if="moves.length === 0">Both trips are the same</p>

    <QuickActions
      v-if="activeConflict"
      @keep-yours="keepYours"
      @take-incoming="takeIncoming"
      @keep-both="keepBoth"
      @reset="resetSelections"
    />

    <p
      v-if="emptyDayIndex === activeDayIndex"
      class="merge-view__problem"
      role="alert"
    >
      Keep at least one stop on this day.
    </p>
    <PaperButton kind="primary" @click="handleApply"
      >Save this trip</PaperButton
    >
  </div>
</template>

<style scoped>
.merge-view {
  display: grid;
  gap: var(--paper-margin);
  min-inline-size: 0;
}

.merge-view__count {
  font-weight: 700;
}

.merge-view__pager {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--paper-gap);
  text-align: center;
}

.merge-view__problem {
  color: var(--paper-pen);
  font-weight: 700;
}
</style>
