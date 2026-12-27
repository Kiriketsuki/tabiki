<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton, PaperMessage } from '@/shared/ui/paper'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import { computed, useTemplateRef } from 'vue'
import { useDayMapSpace } from '../composables/use-day-map'
import { useStripSize } from '../composables/use-strip-size'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { stopsInOrder } from '../utils/stop-order'
import { dayWords } from '@/shared/date-words'
import ItemRow from './ItemRow.vue'

const props = defineProps<{
  day: PersistedDay
  items: readonly PersistedItem[]
  isToday?: boolean
  nextItemId?: string
}>()

const emit = defineEmits<{
  toggle: []
  'create-item': [dayId: string]
  'select-item': [item: PersistedItem]
}>()

const readOnly = useTripReadOnly()

const mapSpace = useTemplateRef<HTMLElement>('mapSpace')
const stripSize = useStripSize(mapSpace, useTemplateRef<HTMLElement>('heading'))
const stripDayId = useDayMapSpace(
  mapSpace,
  useTemplateRef<HTMLElement>('marginSpace'),
)
const isStrip = computed(() => stripDayId.value === props.day.id)

const label = computed(() => `Day ${props.day.day_number}`)
const title = computed(() =>
  props.day.title === label.value ? '' : props.day.title,
)
const stops = computed(() => stopsInOrder(props.items))
const nextIndex = computed(() =>
  stops.value.findIndex((item) => item.id === props.nextItemId),
)
</script>

<template>
  <div
    class="open-day"
    :data-day-id="day.id"
    :aria-current="isToday ? 'date' : undefined"
  >
    <header ref="heading" class="open-day__head" data-day-heading>
      <div class="open-day__name">
        <p class="open-day__when">
          <strong v-if="isToday" class="open-day__today">Today</strong>
          <strong>{{ label }}</strong>
          <span>{{ dayWords(day.date) }}</span>
        </p>
        <h2 v-if="title" class="open-day__title tabiki-hand">
          <bdi dir="auto">{{ title }}</bdi>
        </h2>
      </div>
      <PaperButton
        v-if="!readOnly"
        kind="quiet"
        aria-label="Add stop"
        @click="emit('create-item', day.id)"
      >
        <FieldIcon name="add" />
      </PaperButton>
      <PaperButton
        kind="quiet"
        aria-label="Close this day"
        aria-expanded="true"
        data-day-toggle
        @click="emit('toggle')"
      >
        <FieldIcon name="up" />
      </PaperButton>
    </header>

    <div class="open-day__way" :class="{ 'open-day__way--strip': isStrip }">
      <div
        v-if="isStrip"
        ref="mapSpace"
        class="open-day__map"
        :style="stripSize"
      />
      <ol v-if="stops.length > 0" class="open-day__stops">
        <li v-for="(item, index) in stops" :key="item.id">
          <ItemRow
            :item="item"
            :number="index + 1"
            :mark="
              index === nextIndex
                ? 'next'
                : index < nextIndex
                  ? 'past'
                  : undefined
            "
            @select="emit('select-item', $event)"
          />
        </li>
      </ol>
      <PaperMessage v-else kind="empty">
        <FieldIcon name="empty" /> No stops on this day yet
      </PaperMessage>
    </div>
    <div v-if="isStrip" ref="marginSpace" />
  </div>
</template>

<style scoped>
.open-day {
  padding-block-end: var(--paper-margin);
  border-block-end: var(--paper-line);
}

/* The heading stays while the stops of a long day pass below it. */
.open-day__head {
  position: sticky;
  inset-block-start: 0;
  z-index: 2;
  padding-block: var(--paper-gap);
  background: var(--paper-bg);
  display: flex;
  align-items: center;
  gap: var(--paper-gap);
}

.open-day__name {
  flex: 1;
  min-width: 0;
}

.open-day__when {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--paper-gap);
  font: var(--paper-small);
  color: var(--paper-quiet);
}

.open-day__when > strong {
  color: var(--paper-ink);
}

.open-day__when > .open-day__today {
  color: var(--paper-pen);
}

.open-day__title {
  margin-block-start: var(--paper-unit);
  font: var(--paper-title);
  font-family: var(--paper-hand);
  font-weight: 400;
  color: inherit;
  text-wrap: balance;
}

.open-day__way--strip {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  gap: var(--paper-margin);
}

/* The whole way stays in sight while the list scrolls beside it. */
.open-day__map {
  position: sticky;
  align-self: start;
  height: 100%;
}

.open-day__stops {
  list-style: none;
  padding: 0;
}
</style>
