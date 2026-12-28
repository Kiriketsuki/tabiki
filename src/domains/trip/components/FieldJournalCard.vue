<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { format, parseISO } from 'date-fns'
import { isFollowedTripId } from '@/domains/sharing/models/followed-trip'
import { isExampleTripId } from '../example-trip'
import { TRIP_ACTIONS_KEY } from '@/domains/trip-data/injection-keys'
import { prefersReducedMotion } from '@/shared/motion'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton, PaperMessage, PaperRow } from '@/shared/ui/paper'
import type { PersistedTrip } from '../models/persisted'
import TravelYearWaveform from './TravelYearWaveform.vue'

interface TripRow {
  readonly trip: PersistedTrip
  readonly continent: string
  readonly tags: readonly string[]
  readonly number: number
  readonly when?: string
}

const props = defineProps<{
  rows: readonly TripRow[]
  filtered: readonly TripRow[]
  highlightedTripId: string | null
  year: number
}>()

const emit = defineEmits<{
  'select-trip': [trip: PersistedTrip]
  reveal: [tripId: string]
}>()

const actions = inject(TRIP_ACTIONS_KEY)
const continents = defineModel<string[]>('continents', { required: true })
const tags = defineModel<string[]>('tags', { required: true })
const places = computed(() =>
  [...new Set(props.rows.map((row) => row.continent))].sort(),
)
const allTags = computed(() =>
  [...new Set(props.rows.flatMap((row) => row.tags))].sort(),
)
const results = computed(() => props.filtered.map((row) => row.trip))
// The wide sheet has the index beside the map. On a phone, leave the first
// row in reach until the traveller asks for the filters.
const toolsOpen = ref(
  getComputedStyle(document.documentElement)
    .getPropertyValue('--paper-columns')
    .trim() === '12',
)
const hasFilters = computed(
  () =>
    places.value.length > 1 ||
    continents.value.length > 0 ||
    allTags.value.length > 0,
)

const showYears = computed(() => {
  const trips = results.value
  if (trips.length < 2) return false
  const year = trips[0].start_date.slice(0, 4)
  return trips.some(
    (trip) =>
      trip.start_date.slice(0, 4) !== year ||
      trip.end_date.slice(0, 4) !== year,
  )
})

function toggle(selected: string[], item: string) {
  return selected.includes(item)
    ? selected.filter((value) => value !== item)
    : [...selected, item]
}

function dates({ start_date: start, end_date: end }: PersistedTrip) {
  const last = format(parseISO(end), 'd MMM yyyy')
  if (start === end) return last
  const pattern =
    start.slice(0, 7) === end.slice(0, 7)
      ? 'd'
      : start.slice(0, 4) === end.slice(0, 4)
        ? 'd MMM'
        : 'd MMM yyyy'
  return format(parseISO(start), pattern) + ' to ' + last
}

const hasOwnTrip = computed(() =>
  props.rows.some(({ trip }) => !isExampleTripId(trip.id)),
)

function location(row: TripRow) {
  if (isExampleTripId(row.trip.id)) return 'Made-up trip'
  return isFollowedTripId(row.trip.id)
    ? 'Shared with you · ' + row.continent
    : row.continent
}

const items = ref<HTMLElement[]>([])
function reveal(tripId: string) {
  const item = items.value.find((row) => row.dataset.tripId === tripId)
  item?.querySelector('button')?.focus({ preventScroll: true })
  item?.scrollIntoView({
    behavior: prefersReducedMotion() ? 'instant' : 'smooth',
    block: 'nearest',
  })
}
defineExpose({ reveal })
</script>

<template>
  <section class="field-journal" aria-label="Your trips">
    <slot v-if="hasOwnTrip" name="reminder" />
    <PaperButton
      v-if="hasFilters || showYears"
      class="field-journal__toggle"
      kind="quiet"
      :aria-expanded="toolsOpen"
      aria-controls="trip-tools"
      @click="toolsOpen = !toolsOpen"
    >
      {{ hasFilters ? (showYears ? 'Filters and years' : 'Filters') : 'Years' }}
      <FieldIcon :name="toolsOpen ? 'up' : 'down'" />
    </PaperButton>
    <div
      v-if="hasFilters || showYears"
      v-show="toolsOpen"
      id="trip-tools"
      class="field-journal__tools"
    >
      <div
        v-if="places.length > 1 || continents.length"
        class="field-journal__chips paper-choice"
        role="group"
        aria-label="Show by continent"
      >
        <button
          v-for="place in places"
          :key="place"
          type="button"
          :aria-pressed="continents.includes(place)"
          @click="continents = toggle(continents, place)"
        >
          {{ place }}
        </button>
      </div>
      <div
        v-if="allTags.length"
        class="field-journal__chips paper-choice"
        role="group"
        aria-label="Show by tag"
      >
        <button
          v-for="tag in allTags"
          :key="tag"
          type="button"
          :aria-pressed="tags.includes(tag)"
          @click="tags = toggle(tags, tag)"
        >
          #{{ tag }}
        </button>
      </div>
      <TravelYearWaveform
        v-if="showYears"
        :trips="results"
        :year="year"
        @reveal="emit('reveal', $event)"
      />
    </div>
    <div v-if="!hasOwnTrip" class="field-journal__start">
      <PaperMessage v-if="!rows.length" kind="empty"
        >No trips yet.</PaperMessage
      >
      <div v-if="actions" class="field-journal__actions">
        <PaperButton
          kind="primary"
          aria-haspopup="dialog"
          @click="actions.newTrip($event.currentTarget)"
        >
          New trip
        </PaperButton>
        <RouterLink class="paper-button" :to="actions.importPage"
          >Import</RouterLink
        >
      </div>
      <p>Plan a trip and see each day on your phone, also without a signal.</p>
    </div>
    <ul v-if="rows.length" class="field-journal__list paper-index">
      <li
        v-for="row in filtered"
        :key="row.trip.id"
        ref="items"
        :data-trip-id="row.trip.id"
        class="field-journal__row"
        :class="{
          'field-journal__row--active': highlightedTripId === row.trip.id,
        }"
      >
        <PaperRow
          hand
          :label="String(row.number)"
          :detail="row.when"
          :name="row.trip.name"
          :time="dates(row.trip)"
          :meta="location(row)"
          :aria-current="row.when ? 'true' : undefined"
          :aria-label="
            [row.trip.name, location(row), dates(row.trip), row.when]
              .filter(Boolean)
              .join(' · ')
          "
          @click="emit('select-trip', row.trip)"
        />
      </li>
      <li v-if="!filtered.length">
        <PaperMessage kind="empty">No trips match these filters.</PaperMessage>
      </li>
    </ul>
    <slot name="after" />
  </section>
</template>

<style scoped>
.field-journal,
.field-journal__tools {
  display: grid;
  align-content: start;
  gap: var(--paper-gap);
}

/* A row as wide as the page. Its words start at the margin. */
.field-journal__toggle {
  justify-content: space-between;
  border-inline: 0;
  border-block-end-color: var(--paper-quiet);
  padding-inline: 0;
}

/* The list below has its own line, so a closed row needs none. */
.field-journal__toggle[aria-expanded='false'] {
  border-block-end-color: transparent;
}

.field-journal__start {
  display: grid;
  gap: var(--paper-gap);
}

.field-journal__actions > * {
  flex: 1 0 calc(50% - var(--paper-gap));
}

.field-journal__actions,
.field-journal__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--paper-gap);
}

.field-journal__actions a {
  text-decoration: none;
}

/* At double text size, the bold words need this room to stay on one line. */
.field-journal__actions .paper-button {
  padding-inline: var(--paper-unit);
}

.field-journal__chips {
  gap: 0 var(--paper-section);
}

/* A short word starts at the margin too, and not in the middle of its place. */
.field-journal__chips button {
  justify-content: start;
  max-width: 100%;
}

.field-journal__list {
  position: relative;
}

.field-journal__list::before {
  content: '';
  position: absolute;
  inset-inline: 0;
  inset-block-start: 0;
  border-block-start: var(--paper-line);
}

.field-journal__row {
  container-type: inline-size;
  scroll-margin-block: var(--paper-gap);
}

.field-journal__row--active {
  background: var(--paper-panel);
  box-shadow: inset var(--paper-unit) 0 var(--paper-pen);
}

.field-journal__row .paper-row {
  /* The first column holds the word "Today", also with larger text. */
  grid-template-columns:
    minmax(var(--paper-hit), max-content) minmax(0, 1fr)
    var(--paper-margin);
  row-gap: var(--paper-unit);
  padding-block: var(--paper-gap);
}

.field-journal__row :deep(.paper-row > span) {
  grid-row: 1 / span 2;
  text-align: center;
}

.field-journal__row :deep(strong) {
  display: grid;
  place-items: center;
  width: var(--paper-number);
  min-height: var(--paper-number);
  margin-inline: auto;
  border-radius: 50%;
  color: var(--paper-bg);
  background: var(--paper-ink);
  font: var(--paper-small);
  font-weight: 700;
}

.field-journal__row :deep([aria-current] strong) {
  background: var(--paper-pen);
}

/* A word of a trip name must fit the line, so the phone limits its size. */
.field-journal__row :deep(.tabiki-hand) {
  font: var(--paper-title);
  font-size: var(--paper-fit-title);
  font-weight: 400;
  font-family: var(--paper-hand);
}

.field-journal__row :deep(.paper-meta) {
  grid-column: 2;
  justify-content: start;
  row-gap: 0;
}

.field-journal__row :deep(.paper-meta > span)::before {
  content: '·';
  margin-inline-end: var(--paper-gap);
}

.field-journal__row :deep(.paper-row > svg) {
  grid-row: 1 / span 2;
  grid-column: 3;
}
</style>
