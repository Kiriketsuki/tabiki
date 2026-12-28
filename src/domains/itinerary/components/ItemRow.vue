<script setup lang="ts">
import { computed } from 'vue'
import ring from '@/assets/pen/ring.svg?raw'
import { durationText } from '@/domains/today/today-text'
import { stopSign } from '@/shared/stop-sign'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'

const props = defineProps<{
  item: PersistedItem
  /** The place of the stop in its day. The map shows the same number. */
  number?: number
  /** Only one stop is large, and grey stops are over. */
  mark?: 'next' | 'past'
  isNow?: boolean
}>()
const context = useTripContextStore()

const emit = defineEmits<{
  select: [item: PersistedItem]
}>()

const linkedBookingCount = computed(
  () => context.bookingLinksByItemId.get(props.item.id)?.length ?? 0,
)

/** The name of the stop often holds the place already. */
const place = computed(() => {
  const name = props.item.location?.name?.trim()
  if (!name) return undefined
  const known = props.item.name.toLowerCase()
  const words = name.toLowerCase()
  return known.includes(words) || words.includes(known) ? undefined : name
})

const until = computed(() =>
  props.item.time_start ? props.item.time_end : undefined,
)

const facts = computed(() => {
  const count = linkedBookingCount.value
  return [
    place.value,
    // The end time already says how long a stop takes.
    !until.value && props.item.duration && durationText(props.item.duration),
    count > 0 && `${count} ${count === 1 ? 'booking' : 'bookings'}`,
  ].filter((fact): fact is string => Boolean(fact))
})
</script>

<template>
  <button
    type="button"
    class="stop"
    :data-mark="mark"
    :data-item-id="item.id"
    @click="emit('select', item)"
  >
    <span class="stop__number">
      <!-- The ring comes from the checked-in pen marks. -->
      <!-- eslint-disable-next-line vue/no-v-html -->
      <span v-if="mark === 'next'" class="stop__ring" v-html="ring" />
      <b v-if="number">{{ number }}</b>
    </span>

    <span class="stop__words">
      <span class="stop__when">
        <FieldIcon :name="stopSign(item)" />
        <b class="stop__start">{{ item.time_start || '—' }}</b>
        <small v-if="until">to {{ until }}</small>
        <strong v-if="isNow || mark === 'next'" class="stop__state">
          {{ isNow ? 'Now' : 'Next' }}
        </strong>
      </span>
      <span class="stop__name" :class="{ 'stop__name--skipped': item.skipped }">
        {{ item.name }}
      </span>
      <small v-if="facts.length > 0 || item.skipped" class="stop__facts">
        <strong v-if="item.skipped === true">Skipped</strong>
        <bdi v-for="fact in facts" :key="fact" dir="auto">{{ fact }}</bdi>
      </small>
    </span>
  </button>
</template>

<style scoped>
/* One line joins the numbers. Each row draws the part to the next number. */
.stop {
  --column: calc(var(--paper-number) + var(--paper-gap));
  --disc: var(--paper-number);
  --disc-middle: calc(var(--paper-unit) + var(--paper-number) / 2);
  position: relative;
  display: grid;
  grid-template-columns: var(--column) minmax(0, 1fr);
  gap: var(--paper-gap);
  width: 100%;
  min-height: var(--paper-hit);
  padding-block: var(--paper-unit) var(--paper-gap);
  color: inherit;
  font: var(--paper-text);
  text-align: start;
  cursor: pointer;
}

li:not(:last-child) > .stop::before {
  content: '';
  position: absolute;
  inset-block: var(--disc-middle) calc(-1 * var(--disc-middle));
  inset-inline-start: calc(var(--column) / 2 - var(--paper-unit) / 4);
  width: calc(var(--paper-unit) / 2);
  background: var(--paper-pen);
}

.stop__number {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  align-self: start;
  height: var(--disc);
}

.stop__number > b {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--paper-number);
  height: var(--paper-number);
  border-radius: var(--radius-pill);
  background: var(--paper-ink);
  color: var(--paper-bg);
  font: var(--paper-small);
  font-weight: 700;
  box-shadow: 0 0 0 var(--paper-unit) var(--paper-bg);
}

.stop[data-mark='past'] .stop__number > b {
  background: var(--paper-quiet);
}

.stop[data-mark='next'] .stop__number > b {
  background: var(--paper-pen);
}

.stop__ring {
  position: absolute;
  z-index: 1;
  width: var(--disc);
  height: var(--disc);
  color: var(--paper-pen);
}

.stop__ring > :deep(svg) {
  width: 100%;
  height: 100%;
}

.stop__words {
  min-width: 0;
  container-type: inline-size;
}

.stop__when {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 var(--paper-gap);
}

.stop__when > svg {
  align-self: center;
  width: var(--space-5);
  height: var(--space-5);
}

.stop__name,
.stop__facts {
  display: block;
}

.stop__name {
  overflow-wrap: anywhere;
}

.stop__name--skipped {
  text-decoration: line-through;
}

.stop__facts > * + *::before {
  content: '·';
  margin-inline: var(--paper-unit);
}

/* Grey says that the time went by. A line through a stop only means skipped. */
.stop[data-mark='past'] {
  color: var(--paper-quiet);
}

.stop[data-mark='next'] .stop__when {
  color: var(--paper-pen);
}

.stop[data-mark='next'] {
  /* At large sizes the ring must end before the first figure of the time. */
  --disc: min(
    calc(var(--paper-number) * 5 / 3),
    calc(var(--column) + var(--paper-gap))
  );
  --disc-middle: calc(var(--paper-unit) + var(--disc) / 2);
}

.stop__start {
  white-space: nowrap;
}

.stop[data-mark='next'] .stop__start {
  font: var(--paper-fit-time);
}

.stop[data-mark='next'] .stop__name {
  font-weight: 700;
}

.stop__state {
  color: var(--paper-pen);
  font: var(--paper-small);
  font-weight: 700;
  text-transform: uppercase;
}
</style>
