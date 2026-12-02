<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { usePreferencesStore } from '@/shared/stores/preferences-store'
import TripCardCompact from './TripCardCompact.vue'
import TripCardCover from './TripCardCover.vue'
import type { PersistedTrip } from '@/domains/trip/models/persisted'

defineProps<{ trips: readonly PersistedTrip[] }>()
const emit = defineEmits<{ select: [trip: PersistedTrip] }>()
const prefs = usePreferencesStore()
</script>

<template>
  <div v-if="trips.length === 0" class="trip-list__empty">
    <p class="trip-list__empty-title">
      <FieldIcon name="empty" /> No trips yet
    </p>
    <p class="trip-list__empty-subtitle">
      <FieldIcon name="add" /> Create your first trip to get started
    </p>
  </div>

  <div
    v-else-if="prefs.tripCardStyle === 'compact'"
    class="trip-list trip-list--compact"
  >
    <TripCardCompact
      v-for="trip in trips"
      :key="trip.id"
      :trip="trip"
      @click="emit('select', trip)"
    />
  </div>

  <div v-else class="trip-list trip-list--cover">
    <TripCardCover
      v-for="trip in trips"
      :key="trip.id"
      :trip="trip"
      @click="emit('select', trip)"
    />
  </div>
</template>

<style scoped>
.trip-list--compact {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.trip-list--cover {
  display: grid;
  grid-template-columns: 1fr;
  gap: var(--space-4);
}

@media (min-width: 640px) {
  .trip-list--cover {
    grid-template-columns: repeat(2, 1fr);
  }
}

.trip-list__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--space-16) var(--space-4);
  text-align: center;
  border-top: 1px dashed var(--color-rule);
  border-bottom: 1px dashed var(--color-rule);
}

.trip-list__empty-title {
  font-family: var(--font-display);
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--color-ink);
  margin: 0;
}

.trip-list__empty-subtitle {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink-dim);
  margin-top: var(--space-1);
}
</style>
