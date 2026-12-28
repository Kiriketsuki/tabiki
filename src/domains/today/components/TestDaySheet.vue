<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { PersistedTrip } from '@/domains/trip/models/persisted'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { MORNING, testDates } from '../test-day'
import { dayText } from '../today-text'
import SheetProblem from './SheetProblem.vue'
import TodaySheet from './TodaySheet.vue'

/** What the running test shows now. */
export interface ShownMoment {
  readonly tripId: string
  readonly date: string
  readonly time: string
}

const props = defineProps<{
  trips: readonly PersistedTrip[] | undefined
  shown?: ShownMoment
  /** The trip that the person asked for. */
  wantedTripId?: string
  busy: boolean
  error?: string
}>()
const emit = defineEmits<{
  start: [tripId: string, date: string, time: string]
  jump: []
  end: []
  close: []
}>()

const tripId = ref(props.shown?.tripId ?? props.wantedTripId)
const date = ref(props.shown?.date)
const time = ref(props.shown?.time ?? MORNING)

const trip = computed(() => props.trips?.find(({ id }) => id === tripId.value))
const days = computed(() => {
  if (!trip.value) return []
  const { start_date: start, end_date: end } = trip.value
  return testDates(start, end).map((value, index) => ({
    value,
    text:
      index === 0
        ? `The day before, ${dayText(value)}`
        : `Day ${index}, ${dayText(value)}`,
  }))
})

watch(
  () => props.trips,
  (trips) => (tripId.value ??= trips?.at(0)?.id),
  { immediate: true },
)
/** Another trip starts on its first day. */
watch(
  days,
  (options) => {
    if (options.length === 0) return
    if (options.every(({ value }) => value !== date.value)) {
      date.value = options.at(1)?.value
    }
  },
  { immediate: true },
)

function start(): void {
  if (tripId.value && date.value && time.value) {
    emit('start', tripId.value, date.value, time.value)
  }
}
</script>

<template>
  <TodaySheet title="Test a travel day" @close="emit('close')">
    <p v-if="trips?.length === 0">There is no trip on this device yet.</p>
    <form v-else @submit.prevent="start">
      <p v-if="!shown">
        Today then shows a day of your trip as if it is now. A band at the top
        tells you that the test runs.
      </p>
      <template v-if="!shown">
        <label class="today-sheet__label" for="test-trip">Trip</label>
        <span class="today-pick">
          <select id="test-trip" v-model="tripId" class="today-field">
            <option v-for="{ id, name } in trips" :key="id" :value="id">
              {{ name }}
            </option>
          </select>
          <FieldIcon name="down" />
        </span>
      </template>
      <button
        v-else
        type="button"
        class="today-button today-button--main today-test__jump"
        :disabled="busy"
        @click="emit('jump')"
      >
        Jump to the next stop
      </button>

      <label class="today-sheet__label" for="test-day">Day</label>
      <span class="today-pick">
        <select id="test-day" v-model="date" class="today-field">
          <option v-for="{ value, text } in days" :key="value" :value="value">
            {{ text }}
          </option>
        </select>
        <FieldIcon name="down" />
      </span>
      <label class="today-sheet__label" for="test-time">Time</label>
      <input id="test-time" v-model="time" class="today-field" type="time" />

      <p class="today-test__note">
        A change of the plan goes into your trip. At the end of the test, you
        can put the plan back. The test ends by itself after 24 hours.
      </p>

      <div class="today-actions">
        <SheetProblem :texts="[error]" />
        <button
          type="submit"
          class="today-button"
          :class="{ 'today-button--main': !shown }"
          :disabled="busy || !tripId || !date || !time"
        >
          {{ shown ? 'Go to this time' : 'Start the test' }}
        </button>
        <button
          v-if="shown"
          type="button"
          class="today-button"
          @click="emit('end')"
        >
          End the test
        </button>
        <button
          v-else
          type="button"
          class="today-button today-button--wide"
          @click="emit('close')"
        >
          Cancel
        </button>
      </div>
    </form>
  </TodaySheet>
</template>
