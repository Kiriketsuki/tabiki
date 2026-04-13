<script setup lang="ts">
import { ref, onMounted, inject } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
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
    <div class="mb-6 flex items-center justify-between">
      <h1 class="text-2xl font-bold text-gray-900">Trips</h1>
      <RouterLink
        :to="{ name: 'import' }"
        class="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="h-4 w-4"
          aria-hidden="true"
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
        Import .trkip
      </RouterLink>
    </div>

    <div v-if="loading" class="flex items-center justify-center py-20">
      <p class="text-sm text-gray-500">Loading trips...</p>
    </div>

    <div v-else-if="error" class="flex flex-col items-center justify-center py-20 text-center">
      <p class="text-sm text-red-600">{{ error }}</p>
    </div>

    <TripList v-else :trips="trips" @select="onSelect" />
  </div>
</template>
