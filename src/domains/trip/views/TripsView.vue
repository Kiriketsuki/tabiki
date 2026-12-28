<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  inject,
  nextTick,
  onMounted,
  ref,
  shallowRef,
  triggerRef,
  watch,
} from 'vue'
import { useRouter } from 'vue-router'
import type { Map as MapLibreMap } from 'maplibre-gl'
import MapCanvas from '@/domains/map/components/MapCanvas.vue'
import { MAP_CREDIT } from '@/domains/map/services/atlas'
import { useMapCoreStore } from '@/domains/map/stores/use-map-core'
import { useFollowedChanges } from '@/domains/sharing/followed-changes'
import { readShareConfig } from '@/domains/sharing/share-config'
import { useNow } from '@/domains/today/composables/use-now'
import { useTestDayStore } from '@/domains/today/stores/test-day-store'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { backupDue, lastBackup } from '@/domains/trip-data/adapters/backup-file'
import { localDate, phoneTimeZone } from '@/shared/clock'
import { logger } from '@/shared/logger'
import { isPhoneApp } from '@/shared/phone-app'
import { isPoint, type Point } from '@/shared/point'
import { usePreferencesStore } from '@/shared/stores/preferences-store'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import {
  PaperButton,
  PaperMap,
  PaperMessage,
  PaperSheet,
  PaperTitle,
} from '@/shared/ui/paper'
import FieldJournalCard from '../components/FieldJournalCard.vue'
import type { PersistedTrip } from '../models/persisted'
import {
  TripRepository,
  type TripOverview,
} from '../repositories/TripRepository'

const router = useRouter()
const db = inject(DB_KEY)
const preferences = usePreferencesStore()
const testDay = useTestDayStore()
const now = useNow()
const today = computed(() =>
  localDate(now.value, testDay.test?.zone ?? phoneTimeZone()),
)
const canShare = readShareConfig() !== null
const remind = backupDue(lastBackup())

const trips = shallowRef<TripOverview[]>([])
const loading = ref(true)
const error = ref<string | null>(null)
const journal = ref<InstanceType<typeof FieldJournalCard>>()
const highlightedTripId = ref<string | null>(null)
const continents = ref<string[]>([])
const tags = ref<string[]>([])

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
    trips.value = await new TripRepository(db).findOverviews()
    error.value = null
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
const RestoredTrips = defineAsyncComponent(
  () => import('@/domains/trip-data/components/RestoredTrips.vue'),
)
/** A new phone app offers the way over until the person ends it. */
const offersMove = ref(false)

onMounted(async () => {
  await readTrips()
  offersMove.value = isPhoneApp() && !error.value && !trips.value.length
})
useFollowedChanges(() => void readTrips())

// A planning or completed flag can be older than the dates. The latest start
// takes priority when trips overlap, as it does on Today.
function phase(trip: PersistedTrip): number {
  if (trip.end_date < today.value) return 2
  return trip.start_date > today.value ? 1 : 0
}

const rows = computed(() => {
  const ordered = [...trips.value].sort(({ trip: a }, { trip: b }) => {
    const byPhase = phase(a) - phase(b)
    if (byPhase) return byPhase
    if (phase(a) === 0 && testDay.test) {
      const id = testDay.test.tripId
      if (a.id === id || b.id === id)
        return Number(b.id === id) - Number(a.id === id)
    }
    return phase(a) === 1
      ? a.start_date.localeCompare(b.start_date)
      : b.start_date.localeCompare(a.start_date)
  })
  return ordered.map(({ trip, destinations, tags }, index) => {
    const place = destinations.find(isPoint)
    const when = index === 0 ? ['Today', 'Next'][phase(trip)] : undefined
    return {
      trip,
      place,
      continent: continentOf(place),
      tags,
      number: index + 1,
      when,
    }
  })
})

const filtered = computed(() =>
  rows.value.filter(
    (row) =>
      (!continents.value.length || continents.value.includes(row.continent)) &&
      tags.value.every((tag) => row.tags.includes(tag)),
  ),
)
const visibleIds = computed(
  () => new Set(filtered.value.map((row) => row.trip.id)),
)

async function reveal(tripId: string) {
  if (!visibleIds.value.has(tripId)) {
    continents.value = []
    tags.value = []
  }
  if (preferences.fieldJournalCollapsed)
    preferences.setFieldJournalCollapsed(false)
  highlightedTripId.value = tripId
  await nextTick()
  journal.value?.reveal(tripId)
}

function openTrip(trip: PersistedTrip) {
  void router.push({ name: 'trip-detail', params: { slug: trip.slug } })
}

const mapCore = useMapCoreStore()
const map = shallowRef<MapLibreMap>()
const margin = ref<HTMLElement>()
const pinList = ref<HTMLElement>()
const mapError = ref('')
const pins = computed(() =>
  rows.value.flatMap(({ trip, place, number, when }) =>
    place ? [{ trip, place, number, when }] : [],
  ),
)

/** The first trip gets its pin on this map, so it stands here before that trip. */
const isEmpty = computed(
  () => !loading.value && !error.value && !trips.value.length,
)

function pinClass(status: PersistedTrip['status']): string {
  if (status === 'active') return 'trips-pin--upcoming'
  if (status === 'completed') return 'trips-pin--past'
  return 'trips-pin--planning'
}

function pinStyle({ lat, lng }: Point) {
  const p = map.value?.project([lng, lat])
  if (p) return { left: p.x + 'px', top: p.y + 'px' }
  return {
    left: ((lng + 180) / 360) * 100 + '%',
    top: ((90 - lat) / 180) * 100 + '%',
  }
}

/** The first view shows a country with its coasts and large cities, and no streets. */
const COUNTRY_ZOOM = 5.5

// On a narrow map the camera can hit its zoom limit before all the pins fit.
// The index puts the current or next trip with a place first.
function fitPins() {
  const instance = map.value
  const first = pins.value[0]
  if (!instance || !first) return
  mapCore.fitToCoordinates(
    pins.value.map(({ place }) => [place.lng, place.lat]),
    { maxZoom: COUNTRY_ZOOM, atOnce: true },
  )
  function checkFirst() {
    if (!instance || instance !== map.value) return
    const frame = instance.getContainer()
    const centre: [number, number] = [first.place.lng, first.place.lat]
    const { x, y } = instance.project(centre)
    const edge = (pinList.value?.querySelector('button')?.clientWidth ?? 0) / 2
    if (Math.min(x, y, frame.clientWidth - x, frame.clientHeight - y) < edge) {
      instance.jumpTo({ center: centre })
    }
  }
  if (instance.isMoving()) void instance.once('moveend', checkFirst)
  else checkFirst()
}

watch(pins, fitPins)

/** Without a trip, the map shows the continents, from south-west to north-east. */
const CONTINENTS: [[number, number], [number, number]] = [
  [-105, -57],
  [135, 80],
]
function showWorld() {
  map.value?.fitBounds(CONTINENTS, { animate: false })
}

async function onMapReady(instance: MapLibreMap) {
  map.value = instance
  instance.on('move', () => triggerRef(map))
  instance.on('resize', fitPins)
  void instance.once('remove', () => {
    if (map.value === instance) map.value = undefined
  })
  if (isEmpty.value) showWorld()
  else fitPins()

  // Keep MapLibre's live links and scale, including changes of source or zoom.
  const frame = instance.getContainer()
  const credit = frame.querySelector('.maplibregl-ctrl-attrib')
  if (credit) margin.value?.append(credit)
  const { ScaleControl } = await import('maplibre-gl')
  if (map.value !== instance || !margin.value) return
  instance.addControl(new ScaleControl({ maxWidth: 80 }))
  const scale = frame.querySelector('.maplibregl-ctrl-scale')
  if (scale) margin.value.prepend(scale)
}
</script>

<template>
  <PaperSheet
    class="trips-view"
    :class="{
      'trips-view--short': pins.length && trips.length <= 2,
      'trips-view--empty': isEmpty,
    }"
    :split="isEmpty || pins.length > 0"
  >
    <PaperTitle
      title="Your trips"
      :detail="
        filtered.length < trips.length
          ? filtered.length + ' of ' + trips.length
          : undefined
      "
    >
      <template #action>
        <PaperButton
          v-if="!loading && !error && trips.length"
          kind="quiet"
          :aria-expanded="!preferences.fieldJournalCollapsed"
          :aria-label="
            preferences.fieldJournalCollapsed
              ? 'Show your trips'
              : 'Hide your trips'
          "
          aria-controls="trip-index"
          @click="
            preferences.setFieldJournalCollapsed(
              !preferences.fieldJournalCollapsed,
            )
          "
        >
          {{ preferences.fieldJournalCollapsed ? 'Show' : 'Hide' }}
          <FieldIcon
            :name="preferences.fieldJournalCollapsed ? 'down' : 'up'"
          />
        </PaperButton>
      </template>
    </PaperTitle>

    <PaperMessage v-if="loading" class="trips-view__state"
      >Loading trips…</PaperMessage
    >
    <PaperMessage v-else-if="error" kind="alert" class="trips-view__state">{{
      error
    }}</PaperMessage>
    <template v-else>
      <PaperMap v-if="isEmpty || pins.length">
        <div
          class="trips-view__canvas"
          :class="{ 'trips-view__canvas--waiting': !map }"
        >
          <MapCanvas
            :aria-label="isEmpty ? 'World map' : 'World map of your trips'"
            @ready="onMapReady"
            @error="mapError = $event"
            @paper="mapError = ''"
          />
          <!-- Without the map, nobody knows where a pin stands. -->
          <ul
            v-if="pins.length && (map || mapError)"
            ref="pinList"
            class="trips-view__pins"
            aria-label="Trips on the map"
          >
            <li
              v-for="pin in pins"
              :key="pin.trip.id"
              class="trips-pin-item"
              :class="{ 'trips-pin-item--first': pin === pins[0] }"
              :style="pinStyle(pin.place)"
            >
              <button
                type="button"
                class="trips-pin"
                :class="[
                  pinClass(pin.trip.status),
                  {
                    'trips-pin--active': highlightedTripId === pin.trip.id,
                    'trips-pin--dim': !visibleIds.has(pin.trip.id),
                    'trips-pin--lead': pin.when,
                  },
                ]"
                :aria-label="`${pin.trip.name} on the map`"
                @click="reveal(pin.trip.id)"
              >
                <span>{{ pin.number }}</span>
              </button>
            </li>
          </ul>
        </div>
        <template #margin>
          <div ref="margin" class="trips-view__margin">
            <!-- The map brings the same credits when it is ready. -->
            <span
              v-if="!map && mapCore.isOnline"
              class="trips-view__credits"
              v-html="MAP_CREDIT"
            />
          </div>
          <PaperMessage v-if="mapError">{{ mapError }}</PaperMessage>
        </template>
      </PaperMap>
      <!-- Its own place, because the list builds itself anew when the trips come. -->
      <MoveIn v-if="offersMove" @moved="readTrips" @done="offersMove = false" />
      <RestoredTrips
        v-else-if="isPhoneApp() && trips.length"
        :trip-ids="trips.map(({ trip }) => trip.id)"
      />
      <FieldJournalCard
        v-show="!preferences.fieldJournalCollapsed || !trips.length"
        id="trip-index"
        ref="journal"
        v-model:continents="continents"
        v-model:tags="tags"
        :rows="rows"
        :filtered="filtered"
        :highlighted-trip-id="highlightedTripId"
        :year="Number(today.slice(0, 4))"
        @select-trip="openTrip"
        @reveal="reveal"
      >
        <template #reminder>
          <RouterLink
            v-if="remind && trips.length"
            class="backup-reminder"
            to="/settings"
          >
            A week has passed since your last backup. Save a new one in
            Settings.
          </RouterLink>
        </template>
        <template #after>
          <RouterLink v-if="canShare" class="backup-reminder" to="/s">
            Open a shared trip
          </RouterLink>
        </template>
      </FieldJournalCard>
    </template>
  </PaperSheet>
</template>

<style scoped>
.trips-view {
  padding-block-end: var(--paper-section);
}

/* The list takes its height first. The map gets the rest, but at most 60 percent. */
.trips-view--short {
  height: 100%;
  grid-template-rows: auto minmax(min-content, 60%);
}

.trips-view--short .paper-map,
.trips-view--empty .paper-map {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

/* With larger text the page scrolls before the map becomes a strip. */
.trips-view--short :deep(.paper-map > div) {
  flex: 1;
  min-block-size: calc(4 * var(--paper-hit) - var(--paper-row));
}

/* The frame is a square, with and without a signal. On a small phone it gives way,
   so that both actions stay in sight. */
.trips-view--empty {
  height: 100%;
  grid-template-rows: auto minmax(calc(5 * var(--paper-hit)), max-content);
}

.trips-view--empty :deep(.paper-map > div) {
  flex: 0 1 auto;
  aspect-ratio: 1;
  block-size: auto;
  min-block-size: var(--paper-row);
}

.trips-view :deep(figcaption) {
  flex: none;
}

.trips-view__canvas :deep([data-paper]) {
  background-image: url('@/assets/pen/grid.svg');
}

.trips-view > .paper-title,
.trips-view > .trips-view__state {
  grid-column: 1 / -1;
}

/* The sheet shows its grid until the map is there. */
.trips-view__canvas {
  position: relative;
  height: 100%;
  overflow: clip;
  background: var(--paper-bg) url('@/assets/pen/grid.svg');
}

.trips-view__canvas--waiting :deep([data-map-canvas]) {
  visibility: hidden;
}

.trips-view__canvas :deep([data-map-canvas] + div) {
  background: none;
}

.trips-view__canvas :deep([role='status']) {
  /* The same message is announced in the margin, away from the pins. */
  display: none;
}

/* The credits stand beside the scale, or below it when the text is larger. */
.trips-view__margin {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--paper-gap);
  width: 100%;
  min-width: 0;
}

/* It keeps the room of the scale, so nothing jumps when the scale comes. */
.trips-view__margin:not(:has(.maplibregl-ctrl-scale))::before {
  content: '\00a0';
  width: calc(10 * var(--paper-gap));
  padding-block-end: var(--paper-gap);
}

.trips-view__margin :deep(.maplibregl-ctrl) {
  margin: 0;
  padding: 0;
  color: inherit;
  font: inherit;
  background: transparent;
}

.trips-view__margin :deep(.maplibregl-ctrl-scale) {
  flex: none;
  border: none;
  white-space: nowrap;
}

.trips-view__margin :deep(.maplibregl-ctrl-scale)::after {
  content: '';
  display: block;
  height: var(--paper-gap);
  border: var(--paper-line);
  border-color: currentColor;
  background: linear-gradient(to right, currentColor 50%, transparent 50%);
}

.trips-view__credits,
.trips-view__margin :deep(.maplibregl-ctrl-attrib) {
  flex: 1 1 var(--paper-words);
  min-width: 0;
  text-align: end;
}

/* The empty page keeps its first actions in sight, so it has no room for a line more. */
.trips-view--empty .trips-view__credits,
.trips-view--empty :deep(.maplibregl-ctrl-attrib) {
  flex-basis: 0;
}

/* A tall link would push the two lines of the credits apart. */
.trips-view__margin :deep(a) {
  display: inline;
  min-block-size: 0;
}

.trips-view__margin :deep(a),
.backup-reminder {
  max-width: 100%;
  color: inherit;
  text-decoration: underline;
}

.backup-reminder {
  display: flex;
  align-items: center;
  min-height: var(--paper-hit);
}

.trips-view__pins {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.trips-pin-item {
  position: absolute;
  transform: translate(-50%, -50%);
  pointer-events: auto;
}

.trips-pin-item--first,
.trips-pin-item:focus-within {
  z-index: 1;
}

.trips-pin {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--paper-hit);
  height: var(--paper-hit);
  cursor: pointer;
}

.trips-pin span {
  display: grid;
  place-items: center;
  min-width: var(--paper-number);
  min-height: var(--paper-number);
  border: var(--paper-line);
  border-color: var(--paper-bg);
  border-radius: 50%;
  background: var(--paper-ink);
  color: var(--paper-bg);
  font: var(--paper-small);
  font-weight: 700;
}

.trips-pin--past span {
  background: var(--paper-quiet);
}

.trips-pin--dim span {
  color: var(--paper-quiet);
  border-color: currentColor;
  background: var(--paper-bg);
}

.trips-pin--lead span,
.trips-pin--active span {
  background: var(--paper-pen);
  color: var(--paper-bg);
}

.trips-pin--lead::before,
.trips-pin--active::before {
  content: '';
  position: absolute;
  inset: calc((var(--paper-hit) - 5 / 3 * var(--paper-number)) / 2);
  background: var(--paper-pen);
  mask: url('@/assets/pen/ring.svg') center / contain no-repeat;
}
</style>
