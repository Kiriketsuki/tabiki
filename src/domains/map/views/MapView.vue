<script setup lang="ts">
import { computed, inject, onUnmounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import TripMapSurface from '@/domains/map/components/TripMapSurface.vue'
import { useRouteLayerStore } from '@/domains/route/stores/route-layer-store'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { DB_KEY } from '@/domains/trip-data/injection-keys'

const route = useRoute()
const context = useTripContextStore()
const routeLayer = useRouteLayerStore()
const db = inject(DB_KEY)

const tripSlug = computed(() => {
  const candidate = route.query.trip
  if (Array.isArray(candidate)) {
    return candidate[0] ?? null
  }
  return typeof candidate === 'string' && candidate.length > 0
    ? candidate
    : null
})

watch(
  tripSlug,
  async (slug) => {
    context.clear()
    if (!slug) return

    if (!db) {
      await context.loadTrip(slug, () =>
        Promise.reject(new Error('Database not available')),
      )
      return
    }

    const repository = new TripRepository(db)
    routeLayer.start({
      db,
      findTrip: (candidate) => repository.findWithEverything(candidate),
    })
    await context.loadTrip(slug, (candidate) =>
      repository.findWithEverything(candidate),
    )
  },
  { immediate: true },
)

onUnmounted(() => {
  routeLayer.stop()
  context.clear()
})
</script>

<template>
  <div class="flex h-full min-h-0 flex-col bg-stone-100">
    <div
      class="border-b border-stone-200 bg-white/90 px-4 py-4 shadow-sm backdrop-blur"
    >
      <p
        class="text-xs font-semibold uppercase tracking-[0.24em] text-stone-500"
      >
        Map
      </p>
      <h1 class="text-2xl font-semibold text-stone-950">
        {{ context.trip?.name ?? 'Interactive Map' }}
      </h1>
      <p class="mt-1 text-sm text-stone-600">
        <template v-if="tripSlug">
          {{
            context.trip
              ? 'Trip-scoped spatial view with offline tile support.'
              : 'Loading trip map…'
          }}
        </template>
        <template v-else>
          Open this route with a `trip` query, for example
          `/map?trip=japan-2026`.
        </template>
      </p>
    </div>

    <div class="min-h-0 flex-1 p-4">
      <div
        v-if="context.error"
        class="rounded-[1.75rem] border border-rose-300 bg-rose-50 px-6 py-5 text-sm text-rose-900 shadow-sm"
      >
        {{ context.error }}
      </div>

      <div
        v-else-if="!tripSlug"
        class="flex h-full items-center justify-center rounded-[1.75rem] border border-dashed border-stone-300 bg-white/70 px-6 text-center text-sm text-stone-600 shadow-sm"
      >
        Choose a trip first, then open the map with its slug in the query
        string.
      </div>

      <div
        v-else-if="context.loading || !context.trip"
        class="flex h-full items-center justify-center rounded-[1.75rem] border border-stone-200 bg-white/70 px-6 text-sm text-stone-600 shadow-sm"
      >
        Loading map surface…
      </div>

      <TripMapSurface
        v-else
        :trip-id="context.trip.id"
        :trip-name="context.trip.name"
        :destinations="context.destinations"
        :trip-end-date="context.trip.end_date"
      />
    </div>
  </div>
</template>
