<script setup lang="ts">
import { computed } from 'vue'
import DayCardCollapsed from './DayCardCollapsed.vue'
import DayCardExpanded from './DayCardExpanded.vue'
import { useDayExpansion } from '../composables/use-day-expansion'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

const props = defineProps<{
  days: readonly PersistedDay[]
  itemsByDayId: ReadonlyMap<string, readonly PersistedItem[]>
}>()

const emit = defineEmits<{
  'create-item': [dayId: string]
  'select-item': [item: PersistedItem]
}>()

const { isExpanded, toggle, expandAll, collapseAll } = useDayExpansion()

const sortedDays = computed(() =>
  props.days.slice().sort((a, b) => a.day_number - b.day_number)
)

const allDayIds = computed(() => props.days.map(d => d.id))

const anyExpanded = computed(() => props.days.some(d => isExpanded(d.id)))
</script>

<template>
  <div>
    <!-- Header with expand/collapse toggle -->
    <div class="mb-3 flex items-center justify-end">
      <button
        class="rounded-lg px-3 py-1.5 text-sm font-medium text-indigo-600 hover:bg-indigo-50 transition-colors"
        @click="anyExpanded ? collapseAll() : expandAll(allDayIds)"
      >
        {{ anyExpanded ? 'Collapse all' : 'Expand all' }}
      </button>
    </div>

    <!-- Day cards -->
    <div class="space-y-3">
      <template v-for="day in sortedDays" :key="day.id">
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
      </template>
    </div>
  </div>
</template>
