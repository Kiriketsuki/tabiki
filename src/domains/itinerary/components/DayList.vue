<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, nextTick, useTemplateRef } from 'vue'
import { PaperButton } from '@/shared/ui/paper'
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
    todayId?: string | null
    /** The next stop of the trip. The map draws a ring around it. */
    nextItemId?: string
    /** The stops that run now. Today calls each of them "Now". */
    nowItemIds?: readonly string[]
    isExpanded?: (dayId: string) => boolean
    toggle?: (dayId: string) => void
    expandAll?: (dayIds: string[]) => void
    collapseAll?: () => void
  }>(),
  {
    highlightedDayNumbers: () => [],
    todayId: null,
    nextItemId: undefined,
    nowItemIds: () => [],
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

const list = useTemplateRef<HTMLElement>('list')

// The row and the open day are two elements. The keyboard stays on this day.
async function handleToggle(dayId: string): Promise<void> {
  props.toggle(dayId)
  await nextTick()
  list.value
    ?.querySelector<HTMLElement>(
      `[data-day-id="${CSS.escape(dayId)}"] [data-day-toggle]`,
    )
    ?.focus({ preventScroll: true })
}

function isHighlightedDay(dayNumber: number): boolean {
  return props.highlightedDayNumbers?.includes(dayNumber) ?? false
}
</script>

<template>
  <div>
    <ul ref="list" class="day-list">
      <li
        v-for="day in sortedDays"
        :key="day.id"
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
          :is-today="day.id === todayId"
          :next-item-id="nextItemId"
          :now-item-ids="nowItemIds"
          @toggle="handleToggle(day.id)"
          @create-item="emit('create-item', $event)"
          @select-item="emit('select-item', $event)"
        />
        <DayCardCollapsed
          v-else
          :day="day"
          :items="itemsByDayId.get(day.id) ?? []"
          :is-today="day.id === todayId"
          @toggle="handleToggle(day.id)"
        />
      </li>
    </ul>

    <div class="day-list__actions">
      <PaperButton
        v-if="!readOnly"
        kind="quiet"
        class="day-list__add"
        data-testid="add-day"
        @click="emit('add-day')"
      >
        <FieldIcon name="add" /> Add day
      </PaperButton>
      <PaperButton
        kind="quiet"
        class="day-list__all"
        @click="allExpanded ? collapseAll() : expandAll(allDayIds)"
      >
        {{ allExpanded ? 'Close all days' : 'Open all days' }}
      </PaperButton>
    </div>
  </div>
</template>

<style scoped>
.day-list {
  list-style: none;
  padding: 0;
}

.day-list__entry {
  padding-block: var(--paper-unit);
}

.day-list__entry--highlighted {
  animation: day-list-entry-reveal var(--motion-reveal) var(--ease-standard)
    both;
}

.day-list__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--paper-gap);
  padding-block: var(--paper-gap);
}

/* The words start and end on the margin of the page. */
.day-list__actions > * {
  padding-inline: 0;
  border-inline-width: 0;
}

.day-list__all {
  margin-inline-start: auto;
  /* Leave the line of the focus above the bar. */
  scroll-margin-block-end: var(--paper-unit);
}

@keyframes day-list-entry-reveal {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}
</style>
