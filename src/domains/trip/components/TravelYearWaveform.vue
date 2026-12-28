<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { clock, localDate, phoneTimeZone } from '@/shared/clock'
import { usePreferencesStore } from '@/shared/stores/preferences-store'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import type { PersistedTrip } from '../models/persisted'

type Zoom = 'all-time' | 'year'
const props = defineProps<{
  trips: readonly PersistedTrip[]
  year?: number
  zoom?: Zoom
}>()
const emit = defineEmits<{
  'window-change': [{ startYear: number; endYear: number }]
  reveal: [tripId: string]
}>()

const preferences = usePreferencesStore()
const minimized = computed(() => preferences.waveformVisibility === 'minimized')
const thisYear = computed(
  () =>
    props.year ?? Number(localDate(clock.now(), phoneTimeZone()).slice(0, 4)),
)

// A year points to the first matching trip in the index. Include every year
// of a trip that crosses New Year, even if no other trip starts in that year.
const years = computed(() => {
  const first = new Map<number, string>()
  for (const trip of props.trips) {
    const end = Number(trip.end_date.slice(0, 4))
    for (let year = Number(trip.start_date.slice(0, 4)); year <= end; year++) {
      if (!first.has(year)) first.set(year, trip.id)
    }
  }
  return [...first].sort(([a], [b]) => a - b)
})
const currentZoom = ref<Zoom>(
  props.zoom ??
    (preferences.waveformWindow.startYear !== null &&
    preferences.waveformWindow.mode === 'current'
      ? 'year'
      : 'all-time'),
)
watch(
  () => props.zoom,
  (value) => {
    if (value) currentZoom.value = value
  },
)
const all = computed(() => currentZoom.value === 'all-time')
const shown = computed(() =>
  all.value
    ? years.value
    : years.value.filter(([year]) => year === thisYear.value),
)

function applyZoom(zoom: Zoom) {
  currentZoom.value = zoom
  const window =
    zoom === 'year'
      ? { startYear: thisYear.value, endYear: thisYear.value }
      : {
          startYear: (years.value.at(0)?.[0] ?? thisYear.value) - 1,
          endYear: (years.value.at(-1)?.[0] ?? thisYear.value) + 1,
        }
  preferences.setWaveformWindow({
    mode: zoom === 'year' ? 'current' : 'all',
    ...window,
  })
  emit('window-change', window)
}
</script>

<template>
  <section class="trip-years" role="group" aria-label="Your trips by year">
    <div class="trip-years__controls">
      <div class="paper-choice paper-actions">
        <button
          v-for="mode in ['all-time', 'year'] as const"
          :key="mode"
          type="button"
          class="waveform__zoom"
          :aria-pressed="mode === 'all-time' ? all : !all"
          :disabled="minimized"
          @click="applyZoom(mode)"
        >
          {{ mode === 'all-time' ? 'All years' : 'This year' }}
        </button>
      </div>
      <PaperButton
        kind="quiet"
        class="paper-edge"
        :aria-expanded="!minimized"
        :aria-label="minimized ? 'Show the years' : 'Hide the years'"
        @click="
          preferences.setWaveformVisibility(
            minimized ? 'expanded' : 'minimized',
          )
        "
      >
        <FieldIcon :name="minimized ? 'down' : 'up'" />
      </PaperButton>
    </div>
    <div v-if="!minimized" class="trip-years__links">
      <small v-if="!shown.length && !all">{{ thisYear }} · 0 trips</small>
      <PaperButton
        v-for="[tripYear, id] of shown"
        :key="tripYear"
        kind="quiet"
        class="waveform__label"
        @click="emit('reveal', id)"
        >{{ tripYear }}</PaperButton
      >
    </div>
  </section>
</template>

<style scoped>
.trip-years__controls,
.trip-years__links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--paper-gap);
}

.trip-years__controls > .paper-choice {
  flex: 1;
}

.trip-years__links {
  gap: 0 var(--paper-margin);
}

/* The words start at the margin of the page. */
.trip-years__links button {
  justify-content: start;
  border-inline: 0;
  padding-inline: 0;
  text-decoration: underline;
}
</style>
