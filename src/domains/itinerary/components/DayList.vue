<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed } from 'vue'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import DayCardCollapsed from './DayCardCollapsed.vue'
import DayCardExpanded from './DayCardExpanded.vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

const props = withDefaults(
  defineProps<{
    days: readonly PersistedDay[]
    itemsByDayId: ReadonlyMap<string, readonly PersistedItem[]>
    highlightedDayNumbers?: readonly number[]
    isExpanded?: (dayId: string) => boolean
    toggle?: (dayId: string) => void
    expandAll?: (dayIds: string[]) => void
    collapseAll?: () => void
  }>(),
  {
    highlightedDayNumbers: () => [],
    isExpanded: () => () => false,
    toggle: () => () => {},
    expandAll: () => () => {},
    collapseAll: () => () => {},
  },
)

const emit = defineEmits<{
  'add-day': []
  'create-item': [dayId: string]
  'select-item': [item: PersistedItem]
}>()

const readOnly = useTripReadOnly()

const sortedDays = computed(() =>
  props.days.slice().sort((a, b) => a.day_number - b.day_number),
)

const allDayIds = computed(() => props.days.map((d) => d.id))

// Today can be open already, and a person must still open all days with one tap.
const allExpanded = computed(
  () =>
    props.days.length > 0 && props.days.every((d) => props.isExpanded(d.id)),
)

function isHighlightedDay(dayNumber: number): boolean {
  return props.highlightedDayNumbers?.includes(dayNumber) ?? false
}
</script>

<template>
  <div>
    <!-- Header with expand/collapse toggle -->
    <div class="mb-3 flex items-center justify-end">
      <button
        v-if="!readOnly"
        type="button"
        class="mr-auto rounded-md border border-dashed border-edge bg-surface px-3 py-1.5 text-sm font-medium text-accent-primary transition-colors hover:border-accent-primary hover:bg-surface"
        data-testid="add-day"
        @click="emit('add-day')"
      >
        <FieldIcon name="add" /> Add day
      </button>
      <button
        type="button"
        class="rounded-md border border-edge bg-surface px-3 py-1.5 text-sm font-medium text-accent-primary transition-colors hover:border-accent-primary hover:bg-surface"
        @click="allExpanded ? collapseAll() : expandAll(allDayIds)"
      >
        {{ allExpanded ? 'Close all days' : 'Open all days' }}
      </button>
    </div>

    <!-- Day cards -->
    <div class="space-y-2">
      <template v-for="day in sortedDays" :key="day.id">
        <div
          class="day-list__entry"
          :data-day-id="day.id"
          :class="{
            'day-list__entry--highlighted': isHighlightedDay(day.day_number),
          }"
        >
          <DayCardExpanded
            v-if="isExpanded(day.id)"
            :day="day"
            :items="itemsByDayId.get(day.id) ?? []"
            @toggle="toggle(day.id)"
            @create-item="emit('create-item', $event)"
            @select-item="emit('select-item', $event)"
          />
          <DayCardCollapsed
            v-else
            :day="day"
            :items="itemsByDayId.get(day.id) ?? []"
            @toggle="toggle(day.id)"
          />
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
@keyframes day-list-entry-reveal {
  0% {
    opacity: 0;
    transform: translateY(10px);
  }

  100% {
    opacity: 1;
    transform: translateY(0);
  }
}

.day-list__entry--highlighted {
  animation: day-list-entry-reveal var(--motion-reveal) var(--ease-standard)
    both;
}
</style>
