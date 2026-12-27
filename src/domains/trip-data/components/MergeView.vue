<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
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

function formatDate(date: string): string {
  const d = new Date(date + 'T00:00:00')
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
</script>

<template>
  <div
    class="flex flex-col gap-[var(--space-4)]"
    :style="{ fontFamily: 'var(--font-body)' }"
  >
    <!-- Quick actions bar -->
    <QuickActions
      @keep-yours="keepYours"
      @take-incoming="takeIncoming"
      @keep-both="keepBoth"
      @reset="resetSelections"
    />

    <!-- Day pagination header -->
    <div
      v-if="conflictCount > 0"
      class="flex items-center justify-between gap-[var(--space-3)] rounded-[var(--radius-card)] bg-[var(--color-surface)] px-[var(--space-4)] py-[var(--space-3)] shadow-[var(--shadow-sm)]"
    >
      <button
        class="flex h-11 w-11 items-center justify-center rounded-[var(--radius-stamp)] text-[var(--color-ink-dim)] transition-colors hover:bg-[var(--color-border)] hover:text-[var(--color-ink)] disabled:cursor-not-allowed disabled:opacity-30"
        :disabled="activeDayIndex === 0"
        aria-label="Previous conflict"
        @click="prevDay"
      >
        <FieldIcon name="back" />
      </button>

      <div class="text-center">
        <div
          class="text-[length:var(--text-sm)] font-semibold text-[var(--color-ink)]"
        >
          Conflict {{ activeDayIndex + 1 }} of {{ conflictCount }}
        </div>
        <div
          v-if="activeConflict"
          class="text-[length:var(--text-xs)] text-[var(--color-ink-dim)]"
        >
          {{ formatDate(activeConflict.date) }}
        </div>
      </div>

      <button
        class="flex h-11 w-11 items-center justify-center rounded-[var(--radius-stamp)] text-[var(--color-ink-dim)] transition-colors hover:bg-[var(--color-border)] hover:text-[var(--color-ink)] disabled:cursor-not-allowed disabled:opacity-30"
        :disabled="activeDayIndex >= conflictCount - 1"
        aria-label="Next conflict"
        @click="nextDay"
      >
        <FieldIcon name="next" />
      </button>
    </div>

    <!-- Active conflict layout — responsive -->
    <div
      v-if="activeConflict"
      class="rounded-[var(--radius-card)] bg-[var(--color-surface)] p-[var(--space-4)] shadow-[var(--shadow-sm)]"
    >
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
    </div>

    <!-- Empty state -->
    <div
      v-else
      class="rounded-[var(--radius-card)] bg-[var(--color-surface)] p-[var(--space-8)] text-center shadow-[var(--shadow-sm)]"
    >
      <div class="text-[length:var(--text-base)] text-[var(--color-ink-dim)]">
        No conflicts to resolve
      </div>
    </div>

    <p
      v-if="emptyDayIndex === activeDayIndex"
      class="text-right text-[length:var(--text-sm)] text-[var(--color-ink)]"
      role="alert"
    >
      <FieldIcon name="warning" /> Keep at least one stop on this day.
    </p>

    <!-- Apply button -->
    <div class="flex justify-end">
      <button
        class="rounded-[var(--radius-stamp)] bg-[var(--color-accent-primary)] px-[var(--space-6)] py-[var(--space-3)] text-[length:var(--text-sm)] font-semibold text-on-accent shadow-[var(--shadow-sm)] transition-opacity hover:opacity-90 active:opacity-80"
        @click="handleApply"
      >
        <FieldIcon name="check" /> Apply Merge
      </button>
    </div>
  </div>
</template>
