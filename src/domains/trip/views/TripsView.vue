<script setup lang="ts">
import { ref, onMounted, inject } from 'vue'
import { useRouter } from 'vue-router'
import TripList from '../components/TripList.vue'
import { TripRepository } from '../repositories/TripRepository'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import type { PersistedTrip } from '@/domains/trip/models/persisted'

const router = useRouter()
const db = inject(DB_KEY)

const trips = ref<PersistedTrip[]>([])
const loading = ref(true)
const error = ref<string | null>(null)

onMounted(async () => {
  if (!db) {
    error.value = 'Database not available'
    loading.value = false
    return
  }

  try {
    const repo = new TripRepository(db)
    trips.value = await repo.findAll()
  } catch (err: unknown) {
    error.value = err instanceof Error ? err.message : 'Failed to load trips'
  } finally {
    loading.value = false
  }
})

function onSelect(trip: PersistedTrip): void {
  void router.push({ name: 'trip-detail', params: { slug: trip.slug } })
}
</script>

<template>
  <div class="mx-auto max-w-3xl px-4 py-6">
    <h1 class="mb-6 text-2xl font-bold text-gray-900">Trips</h1>

    <div v-if="loading" class="flex items-center justify-center py-20">
      <p class="text-sm text-gray-500">Loading trips...</p>
    </div>

    <div v-else-if="error" class="flex flex-col items-center justify-center py-20 text-center">
      <p class="text-sm text-red-600">{{ error }}</p>
    </div>

    <TripList v-else :trips="trips" @select="onSelect" />
  </div>
</template>
