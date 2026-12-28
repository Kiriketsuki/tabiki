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
  <p v-if="isOffered" class="try-today">
    This trip is over.
    <button
      type="button"
      :disabled="store.wantedTripId !== undefined"
      @click="store.wantedTripId = tripId"
    >
      Try the Today screen on one of its days.
    </button>
  </p>
</template>

<style scoped>
.try-today {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--paper-gap);
  padding-inline: var(--paper-margin);
  color: var(--paper-quiet);
  font: var(--paper-small);
}

.try-today button {
  min-height: var(--paper-hit);
  color: var(--paper-ink);
  text-align: start;
  text-decoration: underline;
  text-underline-offset: var(--paper-unit);
}

.try-today button:disabled {
  background: none;
  color: var(--paper-quiet);
}
</style>
