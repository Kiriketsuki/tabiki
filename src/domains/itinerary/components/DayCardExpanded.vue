<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import { computed } from 'vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import ItemRow from './ItemRow.vue'

const props = defineProps<{
  day: PersistedDay
  items: readonly PersistedItem[]
}>()

const emit = defineEmits<{
  toggle: []
  'create-item': [dayId: string]
  'select-item': [item: PersistedItem]
}>()

const readOnly = useTripReadOnly()

const weekday = computed(() =>
  new Date(props.day.date + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'long',
  }),
)

const formattedDate = computed(() =>
  new Date(props.day.date + 'T00:00:00').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  }),
)

const sortedItems = computed(() => {
  const timed = props.items
    .filter((i) => i.time_start)
    .slice()
    .sort((a, b) => {
      if (a.time_start === b.time_start) return a.sort_order - b.sort_order
      return a.time_start! < b.time_start! ? -1 : 1
    })
  const timeless = props.items.filter((i) => !i.time_start)
  return [...timed, ...timeless]
})
</script>

<template>
  <div
    class="rounded-card border border-border bg-card shadow-sm"
    :data-day-id="day.id"
  >
    <!-- Header -->
    <div
      class="flex items-center justify-between border-b border-border px-4 py-3"
    >
      <div>
        <div class="flex items-center gap-2 text-sm text-pencil">
          <span class="font-semibold text-ink">Day {{ day.day_number }}</span>
          <span>·</span>
          <span>{{ weekday }}</span>
          <span>·</span>
          <span>{{ formattedDate }}</span>
        </div>
        <p v-if="day.title" class="mt-0.5 text-sm font-medium text-pencil">
          {{ day.title }}
        </p>
      </div>
      <div class="flex items-center gap-1">
        <button
          v-if="!readOnly"
          class="flex h-11 w-11 items-center justify-center rounded-md border border-border bg-surface text-accent-primary transition-colors hover:border-accent-primary hover:bg-surface"
          aria-label="Add item"
          @click="emit('create-item', day.id)"
        >
          <FieldIcon name="add" />
        </button>
        <button
          class="flex h-11 w-11 items-center justify-center rounded-md text-ink-dim transition-colors hover:bg-surface hover:text-pencil"
          aria-label="Collapse day"
          @click="emit('toggle')"
        >
          <FieldIcon name="up" />
        </button>
      </div>
    </div>

    <!-- Items list -->
    <div class="px-3 py-2">
      <template v-if="sortedItems.length > 0">
        <ItemRow
          v-for="item in sortedItems"
          :key="item.id"
          :item="item"
          @select="emit('select-item', $event)"
        />
      </template>
      <p v-else class="py-8 text-center text-sm text-ink-dim">
        <FieldIcon name="empty" /> No items planned for this day
      </p>
    </div>
  </div>
</template>
