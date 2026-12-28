<script setup lang="ts">
import { computed } from 'vue'
import { clock, localDate, phoneTimeZone } from '@/shared/clock'
import { useTestDayStore } from '../stores/test-day-store'

const props = defineProps<{ tripId: string; endDate: string }>()

const store = useTestDayStore()
/** The Today tab shows a trip that runs, so only a past trip needs this way. */
const isOffered = computed(
  () => !store.test && props.endDate < localDate(clock.now(), phoneTimeZone()),
)
</script>

<template>
  <section v-if="isOffered" class="try-today" aria-label="Today screen">
    <p>
      On a travel day, the Today screen shows your next stop. This trip is over,
      but you can still try it.
    </p>
    <button
      type="button"
      :disabled="store.wantedTripId !== undefined"
      @click="store.wantedTripId = tripId"
    >
      Try the Today screen
    </button>
  </section>
</template>

<style scoped>
.try-today {
  display: grid;
  gap: var(--paper-gap);
  margin: var(--paper-margin) var(--paper-margin) 0;
  padding-block: var(--paper-gap) var(--paper-margin);
  border-block: var(--paper-line);
  color: var(--paper-ink);
  font: var(--paper-text);
}

.try-today button {
  min-height: var(--paper-hit);
  padding: var(--paper-unit) var(--paper-margin);
  background: var(--paper-ink);
  color: var(--paper-bg);
  font-weight: 700;
}

.try-today button:disabled {
  background: var(--paper-panel);
  color: var(--paper-quiet);
}
</style>
