<script setup lang="ts">
import { isPoint, type Point } from '@/shared/point'
import { prefersReducedMotion } from '@/shared/motion'
import {
  computed,
  defineAsyncComponent,
  inject,
  onMounted,
  ref,
  shallowRef,
} from 'vue'
import { useRouter } from 'vue-router'
import type { Map as MapLibreMap } from 'maplibre-gl'
import MapCanvas from '@/domains/map/components/MapCanvas.vue'
import FieldJournalCard from '@/domains/trip/components/FieldJournalCard.vue'
import TravelYearWaveform from '@/domains/trip/components/TravelYearWaveform.vue'
import { logger } from '@/shared/logger'
import { isPhoneApp } from '@/shared/phone-app'
import AmbientContour from '@/shared/ui/AmbientContour.vue'
import { useFollowedChanges } from '@/domains/sharing/followed-changes'
import { readShareConfig } from '@/domains/sharing/share-config'
import { TripRepository } from '../repositories/TripRepository'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { backupDue, lastBackup } from '@/domains/trip-data/adapters/backup-file'
import type {
  PersistedDestination,
  PersistedTrip,
} from '@/domains/trip/models/persisted'

const router = useRouter()
const db = inject(DB_KEY)
const canShare = readShareConfig() !== null
const remind = backupDue(lastBackup())

const trips = ref<PersistedTrip[]>([])
const destinationsByTrip = shallowRef<
  Record<string, readonly PersistedDestination[]>
>({})
const tagsByTrip = shallowRef<Record<string, readonly string[]>>({})
const loading = ref(true)
const error = ref<string | null>(null)
const highlightedTripId = ref<string | null>(null)
const mapInstance = ref<MapLibreMap | null>(null)
const mapVersion = ref(0)
const activeFilters = ref<{ continents: string[]; tags: string[] }>({
  continents: [],
  tags: [],
})

function continentOf(point: Point | undefined): string {
  if (!point) return 'No place yet'
  const { lat, lng } = point
  // Very coarse continent mapping — acceptable for filter buckets only.
  if (lng >= -20 && lng <= 60 && lat >= 35 && lat <= 72) return 'Europe'
  if (lng >= 60 && lng <= 180 && lat >= 0 && lat <= 80) return 'Asia'
  if (lng >= -170 && lng <= -30 && lat >= 15) return 'America'
  if (lat < 15 && lng >= -90 && lng <= -30) return 'America'
  if (lng >= -20 && lng <= 55 && lat < 35 && lat >= -40) return 'Africa'
  if (lng >= 110 && lng <= 180 && lat < 0) return 'Oceania'
  if (lat < -60) return 'Antarctica'
  return 'No place yet'
}

async function readTrips(): Promise<void> {
  if (!db) {
    error.value = 'Storage is unavailable. Reload Tabiki.'
    loading.value = false
    return
  }

  try {
    const overviews = await new TripRepository(db).findOverviews()
    trips.value = overviews.map(({ trip }) => trip)
    destinationsByTrip.value = Object.fromEntries(
      overviews.map(({ trip, destinations }) => [trip.id, destinations]),
    )
    tagsByTrip.value = Object.fromEntries(
      overviews.map(({ trip, tags }) => [trip.id, tags]),
    )
  } catch (err: unknown) {
    error.value =
      'Tabiki could not open your trips. Close the app and open it again.'
    logger.error('[trips] load failed', err)
  } finally {
    loading.value = false
  }
}

// Only the phone app needs it, so the web app does not load it.
const MoveIn = defineAsyncComponent(
  () => import('@/domains/trip-data/components/MoveIn.vue'),
)
/** A new phone app offers the way over until the person ends it. */
const offersMove = ref(false)

onMounted(async () => {
  await readTrips()
  offersMove.value = isPhoneApp() && !error.value && !trips.value.length
})
useFollowedChanges(() => void readTrips())

const tripRows = computed(() => {
  return trips.value.map((trip) => {
    const dests = destinationsByTrip.value[trip.id] ?? []
    const continent = continentOf(dests.find(isPoint))
    const tags = tagsByTrip.value[trip.id] ?? []
    return { trip, continent, tags }
  })
})

const allContinents = computed<string[]>(() => {
  const set = new Set<string>()
  for (const r of tripRows.value) set.add(r.continent)
  return [...set].sort()
})

const allTags = computed<string[]>(() => {
  const set = new Set<string>()
  for (const r of tripRows.value) for (const t of r.tags) set.add(t)
  return [...set].sort()
})

const filteredTripRows = computed(() => {
  const cont = new Set(activeFilters.value.continents)
  const tg = new Set(activeFilters.value.tags)
  return tripRows.value.filter((row) => {
    if (cont.size > 0 && !cont.has(row.continent)) return false
    if (tg.size > 0) {
      for (const t of tg) {
        if (!row.tags.includes(t)) return false
      }
    }
    return true
  })
})

const filteredTripIds = computed(
  () => new Set(filteredTripRows.value.map((r) => r.trip.id)),
)

const pinPositions = computed(() => {
  const items: {
    tripId: string
    name: string
    lat: number
    lng: number
    status: PersistedTrip['status']
  }[] = []
  for (const row of tripRows.value) {
    const dests = destinationsByTrip.value[row.trip.id] ?? []
    for (const d of dests) {
      if (isPoint(d)) {
        items.push({
          tripId: row.trip.id,
          name: row.trip.name,
          lat: d.lat,
          lng: d.lng,
          status: row.trip.status,
        })
        break
      }
    }
  }
  return items
})

function pinClass(status: PersistedTrip['status']): string {
  if (status === 'active') return 'trips-pin--upcoming'
  if (status === 'completed') return 'trips-pin--past'
  return 'trips-pin--planning'
}

/* Project lat/lng to viewport % via current MapLibre map if available,
   otherwise fall back to equirectangular projection. */
function pinStyle(lat: number, lng: number): Record<string, string> {
  // Read mapVersion so pan/zoom triggers recomputation.
  void mapVersion.value
  const map = mapInstance.value
  if (map) {
    const point = map.project([lng, lat])
    return {
      left: `${point.x}px`,
      top: `${point.y}px`,
    }
  }
  const x = ((lng + 180) / 360) * 100
  const y = ((90 - lat) / 180) * 100
  return { left: `${x}%`, top: `${y}%` }
}

function onSelectTrip(trip: PersistedTrip): void {
  void router.push({ name: 'trip-detail', params: { slug: trip.slug } })
}

function onPinTap(tripId: string): void {
  highlightedTripId.value = tripId
  const row = document.querySelector<HTMLElement>(
    `.field-journal [data-trip-id="${tripId}"]`,
  )
  row?.scrollIntoView({
    behavior: prefersReducedMotion() ? 'instant' : 'smooth',
    block: 'center',
  })
}

function onFilterChange(filters: { continents: string[]; tags: string[] }) {
  activeFilters.value = filters
}

const allDestinations = computed(() =>
  pinPositions.value.map((p) => [p.lng, p.lat] as [number, number]),
)

function onMapReady(map: MapLibreMap) {
  mapInstance.value = map
  map.on('move', () => {
    mapVersion.value++
  })
  map.on('zoom', () => {
    mapVersion.value++
  })
}
</script>

<template>
  <div class="trips-view">
    <AmbientContour corner="top-right" size="200px" :opacity="0.4" />
    <AmbientContour corner="bottom-left" size="180px" :opacity="0.35" />

    <div class="trips-view__canvas">
      <MapCanvas
        aria-label="World map of your trips"
        :fit-coordinates="allDestinations"
        @ready="onMapReady"
      />

      <!-- Trip pin overlay -->
      <ul class="trips-view__pins" aria-label="Trips on the map">
        <li
          v-for="pin in pinPositions"
          :key="pin.tripId"
          class="trips-pin-item"
          :style="pinStyle(pin.lat, pin.lng)"
        >
          <button
            type="button"
            class="trips-pin"
            :class="[
              pinClass(pin.status),
              {
                'trips-pin--active': highlightedTripId === pin.tripId,
                'trips-pin--dim': !filteredTripIds.has(pin.tripId),
              },
            ]"
            :aria-label="`${pin.name} on the map`"
            @click="onPinTap(pin.tripId)"
          />
        </li>
      </ul>
    </div>

    <!-- Field Journal card floats over the map -->
    <div class="trips-view__journal-host">
      <FieldJournalCard
        v-if="!loading && !error"
        :trips="tripRows"
        :continents="allContinents"
        :tags="allTags"
        :highlighted-trip-id="highlightedTripId"
        @select-trip="onSelectTrip"
        @filter-change="onFilterChange"
      >
        <template #reminder>
          <MoveIn
            v-if="offersMove"
            @moved="readTrips"
            @done="offersMove = false"
          />
          <RouterLink
            v-if="remind && trips.length"
            class="backup-reminder"
            to="/settings"
          >
            A week has passed since your last backup. Save a new one in
            Settings.
          </RouterLink>
          <RouterLink v-if="canShare" class="backup-reminder" to="/s">
            Open a shared trip
          </RouterLink>
        </template>
      </FieldJournalCard>
    </div>

    <!-- Waveform strip anchored above the tab bar -->
    <TravelYearWaveform
      v-if="!loading"
      class="trips-view__waveform"
      :trips="trips"
    />

    <div v-if="loading" role="status" class="trips-view__state">
      Loading trips…
    </div>
    <div
      v-else-if="error"
      role="alert"
      class="trips-view__state trips-view__state--error"
    >
      {{ error }}
    </div>
  </div>
</template>

<style scoped>
.backup-reminder {
  display: flex;
  align-items: center;
  min-height: 44px;
  color: var(--color-ink);
  font-size: var(--text-sm);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.trips-view {
  position: relative;
  height: 100%;
  width: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--color-ink);
  font-family: var(--font-body);
}

.trips-view__canvas {
  position: absolute;
  inset: 0;
  overflow: hidden;
}

.trips-view__canvas :deep(.maplibregl-map) {
  height: 100%;
  width: 100%;
}

/* The year strip covers the lower edge of the map. */
.trips-view__canvas :deep(.maplibregl-ctrl-bottom-right) {
  top: 0;
  bottom: auto;
}

.trips-view__pins {
  position: absolute;
  inset: 0;
  list-style: none;
  padding: 0;
  margin: 0;
  pointer-events: none;
}

.trips-pin-item {
  position: absolute;
  transform: translate(-50%, -50%);
  pointer-events: auto;
}

.trips-pin {
  /* 44x44 hit target with centered 18x18 visual puck. */
  width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  padding: 0;
  cursor: pointer;
}

.trips-pin::before {
  content: '';
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid var(--color-ink);
  background: var(--color-accent-primary);
  box-shadow: var(--shadow-sm);
  transition:
    transform var(--motion-feedback) var(--ease-standard),
    box-shadow var(--motion-feedback) var(--ease-standard);
}

.trips-pin:hover::before,
.trips-pin--active::before {
  transform: scale(1.25);
  box-shadow: var(--shadow-md);
}

.trips-pin:focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 2px;
  border-radius: 50%;
}

.trips-pin--planning::before {
  background: var(--color-accent-primary);
}

.trips-pin--upcoming::before {
  background: var(--color-accent-info);
}

.trips-pin--past::before {
  background: var(--color-ink-dim);
}

.trips-pin--dim {
  opacity: 0.35;
}

.trips-view__journal-host {
  position: absolute;
  inset: 16px 0 110px 16px;
  pointer-events: none;
  z-index: 4;
}

.trips-view__journal-host > :deep(.field-journal) {
  pointer-events: auto;
}

.trips-view__waveform {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: 3;
}

.trips-view__state {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  padding: var(--space-3) var(--space-4);
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: 4px;
  font-size: var(--text-sm);
  color: var(--color-ink-dim);
  z-index: 6;
}

.trips-view__state--error {
  color: var(--color-accent-danger);
}
</style>
