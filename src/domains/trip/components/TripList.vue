<script setup lang="ts">
import { usePreferencesStore } from '@/shared/stores/preferences-store'
import TripCardCompact from './TripCardCompact.vue'
import TripCardCover from './TripCardCover.vue'
import type { PersistedTrip } from '@/domains/trip/models/persisted'

defineProps<{ trips: readonly PersistedTrip[] }>()
const emit = defineEmits<{ select: [trip: PersistedTrip] }>()
const prefs = usePreferencesStore()
</script>

<template>
  <div v-if="trips.length === 0" class="flex flex-col items-center justify-center py-20 text-center">
    <p class="text-lg font-semibold text-gray-700">No trips yet</p>
    <p class="mt-1 text-sm text-gray-500">Create your first trip to get started</p>
  </div>

  <div v-else-if="prefs.tripCardStyle === 'compact'" class="flex flex-col gap-2">
    <TripCardCompact
      v-for="trip in trips"
      :key="trip.id"
      :trip="trip"
      @click="emit('select', trip)"
    />
  </div>

  <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2">
    <TripCardCover
      v-for="trip in trips"
      :key="trip.id"
      :trip="trip"
      @click="emit('select', trip)"
    />
  </div>
</template>
