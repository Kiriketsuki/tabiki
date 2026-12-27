<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch } from 'vue'
import { localDate, localTime } from '@/shared/clock'
import { useNow } from '../composables/use-now'
import { useTestDay } from '../composables/use-test-day'
import { TEST_DAY_KEY, useTestDayStore } from '../stores/test-day-store'
import { dayText } from '../today-text'
import TestDaySheet from './TestDaySheet.vue'
import TestEndSheet from './TestEndSheet.vue'
import './today.css'

const store = useTestDayStore()
const actions = useTestDay()
const { trips, waiting, isQuestionOpen, busy, error } = actions
const now = useNow()

const shown = computed(() => {
  if (!store.test) return undefined
  const { tripId, zone } = store.test
  return {
    tripId,
    date: localDate(now.value, zone),
    time: localTime(now.value, zone),
  }
})

watch(now, () => store.endWhenOver())
watch(
  () => store.isSheetOpen,
  (isOpen) => {
    if (isOpen) void actions.readTrips()
    else store.wantedTripId = undefined
  },
)
watch(
  () => store.wantedTripId,
  async (tripId) => {
    if (!tripId) return
    await actions.tryTrip(tripId)
    if (!store.isSheetOpen) store.wantedTripId = undefined
  },
)

/** The key is missing when another window clears the whole storage. */
function onStorage({ key }: StorageEvent): void {
  if (key === TEST_DAY_KEY || key === null) store.load()
}
onMounted(() => window.addEventListener('storage', onStorage))
onUnmounted(() => window.removeEventListener('storage', onStorage))
</script>

<template>
  <section v-if="shown" class="test-band" aria-label="Test day">
    <p>Test: {{ dayText(shown.date) }}, {{ shown.time }}</p>
    <button
      type="button"
      aria-haspopup="dialog"
      @click="store.isSheetOpen = true"
    >
      Change
    </button>
    <button type="button" @click="actions.end()">End</button>
  </section>
  <section v-else-if="waiting" class="test-band" aria-label="Test day">
    <p>The test changed your plan.</p>
    <button type="button" aria-haspopup="dialog" @click="isQuestionOpen = true">
      Choose
    </button>
  </section>

  <TestDaySheet
    v-if="store.isSheetOpen"
    :trips="trips"
    :shown="shown"
    :wanted-trip-id="store.wantedTripId"
    :busy="busy"
    :error="error"
    @start="actions.start"
    @jump="actions.jump()"
    @end="actions.end()"
    @close="store.isSheetOpen = false"
  />
  <TestEndSheet
    v-if="waiting && isQuestionOpen && !shown"
    :name="waiting.name"
    :busy="busy"
    :error="error"
    @put-back="actions.putBack(waiting)"
    @keep="actions.keepChanges(waiting)"
    @close="isQuestionOpen = false"
  />
</template>

<style scoped>
.test-band {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--paper-gap);
  padding-inline: max(
    var(--paper-margin),
    (100% - var(--paper-width)) / 2 + var(--paper-margin)
  );
  background: var(--paper-ink);
  color: var(--paper-bg);
  font: var(--paper-small);
}

.test-band p {
  flex: 1;
  min-width: 0;
  padding-block: var(--paper-gap);
  font-variant-numeric: tabular-nums;
}

.test-band button {
  min-width: var(--paper-hit);
  min-height: var(--paper-hit);
  padding-inline: var(--paper-gap);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: var(--paper-unit);
}

/* The last action ends at the margin of the sheet. */
.test-band button:last-child {
  margin-inline-end: calc(-1 * var(--paper-gap));
}

.test-band button:focus-visible {
  outline: var(--paper-focus);
  outline-color: var(--paper-bg);
  outline-offset: calc(-1 * var(--paper-unit));
}
</style>
