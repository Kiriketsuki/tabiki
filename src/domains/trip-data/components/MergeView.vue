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
import MergeDesktop from './MergeDesktop.vue'
import MergeSpine from './MergeSpine.vue'
import MergeOffset from './MergeOffset.vue'

interface Props {
  mergePlan: MergePlan
}

const props = defineProps<Props>()
const emit = defineEmits<{ apply: [choices: Map<string, DayChoice>] }>()

const {
  selectionMap,
  activeDayIndex,
  activeConflict,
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

type Breakpoint = 'desktop' | 'spine' | 'offset'

function getBreakpoint(width: number): Breakpoint {
  if (width >= 768) return 'desktop'
  if (width >= 500) return 'spine'
  return 'offset'
}

const breakpoint = ref<Breakpoint>(getBreakpoint(window.innerWidth))

function handleResize(): void {
  breakpoint.value = getBreakpoint(window.innerWidth)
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
  emit('apply', buildChoices())
}
</script>

<template>
  <div class="merge-view">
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

    <template v-if="activeConflict">
      <MergeDesktop
        v-if="breakpoint === 'desktop'"
        :conflict="activeConflict"
        :selection-map="selectionMap"
        :overlaps="getOverlaps()"
        @toggle-item="toggleItem"
      />
      <MergeSpine
        v-else-if="breakpoint === 'spine'"
        :conflict="activeConflict"
        :selection-map="selectionMap"
        :overlaps="getOverlaps()"
        @toggle-item="toggleItem"
      />
      <MergeOffset
        v-else
        :conflict="activeConflict"
        :selection-map="selectionMap"
        :overlaps="getOverlaps()"
        @toggle-item="toggleItem"
      />
    </template>
    <p v-else>Both trips are the same</p>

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
