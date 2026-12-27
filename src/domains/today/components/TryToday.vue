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
  gap: var(--space-2);
  margin: var(--space-3) var(--space-3) 0;
  padding: var(--space-3);
  border: 1px solid var(--color-edge);
  border-radius: var(--radius-paper);
  background: var(--color-bg);
  color: var(--color-ink);
  font: var(--text-sm) / 1.4 var(--font-body);
}

.try-today button {
  min-height: var(--tap-target);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-stamp);
  background: var(--color-ink);
  color: var(--color-bg);
  font-size: var(--text-base);
  font-weight: 600;
}

.try-today button:disabled {
  opacity: 0.55;
}
</style>
