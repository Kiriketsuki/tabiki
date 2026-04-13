<script setup lang="ts">
import { computed, inject, markRaw, onUnmounted, ref, shallowRef, watch } from 'vue'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type {
  PersistedDay,
  PersistedDestination,
} from '@/domains/trip/models/persisted'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useRouteLayerStore } from '@/domains/route/stores/route-layer-store'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { useMapCoreStore } from '@/domains/map/stores/use-map-core'
import { useTileManagerStore } from '@/domains/map/stores/use-tile-manager'
import { useHeatmapLayer } from '@/domains/map/composables/use-heatmap-layer'
import { useMarkerLayer } from '@/domains/map/composables/use-marker-layer'
import { usePoiLayer } from '@/domains/map/composables/use-poi-layer'
import {
  useStreetLevelLayer,
  type StreetLevelSelection,
} from '@/domains/map/composables/use-streetlevel-layer'
import {
  useRouteLayer,
  type RouteThreadTooltipData,
} from '@/domains/map/composables/use-route-layer'
import {
  usePinStore,
  type PinView,
} from '@/domains/map/stores/use-pin-store'
import type { HeatmapMode } from '@/domains/map/workers/heatmap.worker'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import MapCanvas from '@/domains/map/components/MapCanvas.vue'
import DayChipBar from '@/domains/map/components/DayChipBar.vue'
import MapLayerControl from '@/domains/map/components/MapLayerControl.vue'
import OfflineBanner from '@/domains/map/components/OfflineBanner.vue'
import PinBottomSheet from '@/domains/map/components/PinBottomSheet.vue'
import StreetLevelViewerPanel from '@/domains/map/components/StreetLevelViewerPanel.vue'

const props = withDefaults(
  defineProps<{
    tripId?: string | null
    tripName?: string | null
    destinations?: readonly PersistedDestination[]
    tripEndDate?: string | null
    emptyTitle?: string
    emptyCopy?: string
  }>(),
  {
    tripId: null,
    tripName: null,
    destinations: () => [],
    tripEndDate: null,
    emptyTitle: 'Map workspace',
    emptyCopy:
      'Open a trip with destination coordinates to frame the map automatically.',
  },
)

const CATEGORY_LOOKUP: Record<string, readonly string[]> = {
  all: [],
  food: ['food'],
  sights: ['sightseeing', 'culture', 'nature'],
  shopping: ['shopping'],
  transit: ['transport'],
  stay: ['stay'],
}

const context = useTripContextStore()
const mapCore = useMapCoreStore()
const routeLayer = useRouteLayerStore()
const tileManager = useTileManagerStore()
const pinStore = usePinStore()
const db = inject(DB_KEY, null)

const tripKey = computed(() => props.tripId ?? context.trip?.slug ?? null)
const tripTitle = computed(
  () => props.tripName ?? context.trip?.name ?? props.emptyTitle,
)
const tripEndDate = computed(
  () => props.tripEndDate ?? context.trip?.end_date ?? '',
)
const archiveUrl = computed(() => import.meta.env.VITE_PMTILES_URL?.trim() || '')
const usesArchive = computed(
  () => archiveUrl.value.length > 0 && !/\.json($|\?)/i.test(archiveUrl.value),
)
const hasOfflineRegion = computed(() =>
  tileManager.hasCachedTiles(tripKey.value ?? ''),
)
const needsTileConsent = computed(
  () =>
    tripKey.value !== null &&
    usesArchive.value &&
    tileManager.needsConsent(tripKey.value),
)

const fitCoordinates = computed<readonly [number, number][]>(() => {
  const coordinates: [number, number][] = []
  const destinations =
    props.destinations.length > 0 ? props.destinations : context.destinations

  for (const destination of destinations) {
    if (Number.isFinite(destination.lng) && Number.isFinite(destination.lat)) {
      coordinates.push([destination.lng, destination.lat])
    }
  }

  for (const item of context.items) {
    if (
      item.location?.lng != null &&
      item.location?.lat != null &&
      Number.isFinite(item.location.lng) &&
      Number.isFinite(item.location.lat)
    ) {
      coordinates.push([item.location.lng, item.location.lat])
    }
  }

  return coordinates
})

const mappedStopCount = computed(() => fitCoordinates.value.length)
const mapInstance = shallowRef<MapLibreMap | null>(null)
const mapViewportVersion = ref(0)
const activeDayId = ref<string | null>(null)
const selectedItem = ref<PersistedItem | null>(null)
const selectedDay = ref<PersistedDay | null>(null)
const selectedRoute = ref<RouteThreadTooltipData | null>(null)
const selectedPoiView = ref<PinView | null>(null)
const activePoiId = ref<string | null>(null)
const poiEnabled = ref(true)
const heatmapEnabled = ref(false)
const heatmapMode = ref<HeatmapMode>('discovery')
const streetLevelEnabled = ref(false)
const selectedStreetLevel = ref<StreetLevelSelection | null>(null)
const searchQuery = ref('')
const selectedCategory = ref('all')

const dayMap = computed(() => new Map(context.days.map((day) => [day.id, day])))
const selectedRouteDayLabel = computed(
  () => selectedRoute.value?.day_label ?? '',
)
const poiPins = computed(() => pinStore.poiPins)
const visiblePoiPins = computed(() =>
  poiEnabled.value ? poiPins.value : [],
)
const poiResultCount = computed(() => visiblePoiPins.value.length)
const selectedPinVisible = computed(
  () => selectedItem.value !== null || selectedPoiView.value !== null,
)
const shouldShowPoiStatus = computed(
  () =>
    pinStore.searching ||
    pinStore.promoting ||
    pinStore.error !== null ||
    pinStore.offlineFallbackUsed ||
    poiResultCount.value > 0 ||
    searchQuery.value.trim().length > 0 ||
    selectedCategory.value !== 'all',
)

const helperCopy = computed(() => {
  if (mappedStopCount.value === 0) {
    return props.emptyCopy
  }

  const stopLabel = mappedStopCount.value === 1 ? 'mapped stop' : 'mapped stops'
  return `${mappedStopCount.value} ${stopLabel} ready for route and marker overlays.`
})

const poiStatusCopy = computed(() => {
  if (!poiEnabled.value) {
    return 'POI discovery is hidden. Toggle POI back on to show discovery pins.'
  }

  if (pinStore.searching) {
    return 'Searching POIs in the current map view…'
  }

  if (pinStore.error) {
    return pinStore.error
  }

  if (pinStore.offlineFallbackUsed) {
    if (poiResultCount.value > 0) {
      return `Offline fallback: showing ${poiResultCount.value} cached POI ${poiResultCount.value === 1 ? 'pin' : 'pins'}.`
    }
    return 'Offline with no cached POIs for this search yet.'
  }

  if (poiResultCount.value > 0) {
    return `${poiResultCount.value} discovery ${poiResultCount.value === 1 ? 'pin' : 'pins'} in the current view.`
  }

  if (searchQuery.value.trim().length > 0 || selectedCategory.value !== 'all') {
    return 'No POIs matched this view. Try widening the map or adjusting the filter.'
  }

  return 'Search by name or category to drop discovery pins into the map.'
})

const heatmapModeLabel = computed(() =>
  heatmapMode.value === 'coverage' ? 'Coverage' : 'Discovery',
)
const mapillaryToken = computed(
  () => import.meta.env.VITE_MAPILLARY_TOKEN?.trim() || '',
)
const streetLevelBbox = computed(() => {
  void mapViewportVersion.value
  return getSearchBbox()
})

function deriveExpiry(endDate: string): string {
  const parsed = new Date(endDate)
  if (Number.isNaN(parsed.getTime())) {
    return new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString()
  }

  parsed.setUTCDate(parsed.getUTCDate() + 1)
  return parsed.toISOString()
}

function deriveBbox(
  destinations: readonly PersistedDestination[],
): readonly [number, number, number, number] {
  const valid = destinations.filter(
    (destination) =>
      Number.isFinite(destination.lat) && Number.isFinite(destination.lng),
  )

  if (valid.length === 0) {
    return [-180, -85, 180, 85]
  }

  const lats = valid.map((destination) => destination.lat)
  const lngs = valid.map((destination) => destination.lng)

  return [
    Math.min(...lngs),
    Math.min(...lats),
    Math.max(...lngs),
    Math.max(...lats),
  ]
}

function ensureTileRegion(): void {
  const key = tripKey.value
  if (!key || !usesArchive.value) return

  const destinations =
    props.destinations.length > 0 ? props.destinations : context.destinations
  tileManager.registerTripRegion({
    tripId: key,
    name: tripTitle.value,
    bbox: deriveBbox(destinations),
    pmtilesUrl: archiveUrl.value,
    expiresAt: deriveExpiry(tripEndDate.value),
    bytesEstimate: 0,
  })
}

async function downloadTiles(): Promise<void> {
  const key = tripKey.value
  if (!key) return

  ensureTileRegion()
  await tileManager.downloadRegion(key)
}

function closePinSheet(): void {
  selectedItem.value = null
  selectedDay.value = null
  activePoiId.value = null
  selectedPoiView.value = null
}

function onMoveEnd(): void {
  mapViewportVersion.value += 1
}

function handleMapReady(map: MapLibreMap): void {
  if (mapInstance.value) {
    mapInstance.value.off('moveend', onMoveEnd)
  }
  mapInstance.value = markRaw(map)
  map.on('moveend', onMoveEnd)
}

onUnmounted(() => {
  if (mapInstance.value) {
    mapInstance.value.off('moveend', onMoveEnd)
  }
})

function getSearchBbox():
  | readonly [number, number, number, number]
  | null {
  const bounds = mapInstance.value?.getBounds()
  if (!bounds) return null

  return [
    bounds.getWest(),
    bounds.getSouth(),
    bounds.getEast(),
    bounds.getNorth(),
  ]
}

function resolvePoiCategories(category: string): readonly string[] {
  return CATEGORY_LOOKUP[category] ?? []
}

async function refreshTripContext(): Promise<void> {
  if (!db) return

  const repository = new TripRepository(db)
  await context.refresh((slug) => repository.findWithEverything(slug))
}

async function handlePoiSearch(): Promise<void> {
  const key = tripKey.value
  const bbox = getSearchBbox()
  if (!key || !bbox) return

  poiEnabled.value = true

  try {
    await pinStore.searchPois({
      tripId: key,
      bbox,
      query: searchQuery.value,
      categories: resolvePoiCategories(selectedCategory.value),
      limit: 20,
    })
    if (activePoiId.value) {
      selectedPoiView.value = pinStore.getPinView(activePoiId.value)
    }
  } catch {
    // The pin store already exposes a user-facing error string.
  }
}

async function clearPoiSearch(): Promise<void> {
  searchQuery.value = ''
  selectedCategory.value = 'all'
  activePoiId.value = null
  selectedPoiView.value = null

  if (!tripKey.value) return

  try {
    await pinStore.loadPins(tripKey.value)
  } catch {
    // Preserve the existing store error state.
  }
}

async function handleAddPoiToDay(dayId: string): Promise<void> {
  const key = tripKey.value
  const pin = selectedPoiView.value?.pin
  if (!key || !pin) return

  try {
    const result = await pinStore.promotePoiToItinerary({
      tripId: key,
      dayId,
      pin,
    })

    await refreshTripContext()

    activeDayId.value = dayId
    selectedItem.value =
      context.items.find((item) => item.id === result.item.id) ?? result.item
    selectedDay.value = dayMap.value.get(dayId) ?? null
    activePoiId.value = null
    selectedPoiView.value = null
    selectedRoute.value = null
  } catch {
    // The bottom sheet keeps the pin selected so the user can retry.
  }
}

function formatDistance(distanceM: number): string {
  if (distanceM >= 1000) {
    return `${(distanceM / 1000).toFixed(distanceM >= 10000 ? 0 : 1)} km`
  }
  return `${Math.round(distanceM)} m`
}

function formatDuration(durationS: number): string {
  const minutes = Math.max(1, Math.round(durationS / 60))
  if (minutes < 60) {
    return `${minutes} min`
  }
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  if (remainingMinutes === 0) {
    return `${hours} hr`
  }
  return `${hours} hr ${remainingMinutes} min`
}

const heatmap = useHeatmapLayer({
  map: mapInstance,
  items: computed(() => context.items),
  poiPins,
  days: computed(() => context.days),
  mode: heatmapMode,
  activeDayId,
  enabled: heatmapEnabled,
})

const shouldShowHeatmapStatus = computed(
  () => heatmapEnabled.value || heatmap.error.value !== null,
)
const heatmapStatusTopClass = computed(() =>
  shouldShowPoiStatus.value ? 'top-[22.75rem]' : 'top-[17.25rem]',
)
const heatmapStatusCopy = computed(() => {
  if (!heatmapEnabled.value && !heatmap.error.value) {
    return ''
  }

  if (heatmap.error.value) {
    return heatmap.error.value
  }

  if (heatmap.status.value === 'computing') {
    return `${heatmapModeLabel.value} heatmap computing…`
  }

  const summary = heatmap.summary.value
  if (!summary) {
    return `${heatmapModeLabel.value} heatmap ready.`
  }

  const hotCells = summary.pointCount
  const cellLabel = hotCells === 1 ? 'hot cell' : 'hot cells'

  if (heatmapMode.value === 'coverage') {
    return `${heatmapModeLabel.value} heatmap ready · ${hotCells} ${cellLabel} from ${summary.coverageCount} itinerary points.`
  }

  return `${heatmapModeLabel.value} heatmap ready · ${hotCells} ${cellLabel} from ${summary.poiCount} POIs minus ${summary.coverageCount} planned stops.`
})

const streetLevel = useStreetLevelLayer({
  map: mapInstance,
  bbox: streetLevelBbox,
  enabled: streetLevelEnabled,
  token: mapillaryToken,
  isOnline: () => mapCore.isOnline,
  onSelect: (selection) => {
    selectedStreetLevel.value = selection
    closePinSheet()
    selectedRoute.value = null
  },
})
const streetLevelStatusValue = computed(() => streetLevel.status.value)
const streetLevelErrorValue = computed(() => streetLevel.error.value)

const shouldShowStreetLevelStatus = computed(
  () => streetLevelEnabled.value || streetLevel.error.value !== null,
)
const streetLevelStatusTopClass = computed(() => {
  if (shouldShowHeatmapStatus.value) return 'top-[28.25rem]'
  if (shouldShowPoiStatus.value) return 'top-[22.75rem]'
  return 'top-[17.25rem]'
})
const streetLevelStatusCopy = computed(() => {
  if (!streetLevelEnabled.value && !streetLevel.error.value) {
    return ''
  }

  if (!mapCore.isOnline) {
    return 'Street-level imagery is unavailable while offline.'
  }

  if (mapillaryToken.value.length === 0) {
    return 'Set VITE_MAPILLARY_TOKEN to enable Mapillary street-level imagery.'
  }

  if (streetLevel.error.value) {
    return streetLevel.error.value
  }

  if (streetLevel.loading.value) {
    return 'Loading Mapillary coverage in the current map view…'
  }

  const pointCount = streetLevel.points.value.length
  return `${pointCount} street-level ${pointCount === 1 ? 'point' : 'points'} available in this view.`
})

function openExternalUrl(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer')
}

watch(
  tripKey,
  (key) => {
    activeDayId.value = null
    selectedRoute.value = null
    selectedStreetLevel.value = null
    closePinSheet()
    searchQuery.value = ''
    selectedCategory.value = 'all'

    if (!key) return
    ensureTileRegion()
    void tileManager.restoreCachedRegion(key)
    void pinStore.loadPins(key).catch(() => null)
  },
  { immediate: true },
)

watch(activeDayId, () => {
  selectedRoute.value = null
})

watch(
  visiblePoiPins,
  (pins) => {
    if (!activePoiId.value) return

    const selectedPin = pins.find((pin) => pin.id === activePoiId.value)
    if (!selectedPin) {
      activePoiId.value = null
      selectedPoiView.value = null
      return
    }

    selectedPoiView.value = pinStore.getPinView(selectedPin.id)
  },
  { deep: true },
)

watch(poiEnabled, (enabled) => {
  if (!enabled) {
    activePoiId.value = null
    selectedPoiView.value = null
  }
})

watch(streetLevelEnabled, (enabled) => {
  if (!enabled) {
    selectedStreetLevel.value = null
  }
})

useRouteLayer({
  map: mapInstance,
  routes: computed(() => routeLayer.routes),
  gaps: computed(() => routeLayer.gaps),
  items: computed(() => context.items),
  days: computed(() => context.days),
  activeDayId,
  onRouteClick: (payload) => {
    selectedRoute.value = payload
    selectedStreetLevel.value = null
    closePinSheet()
  },
})

useMarkerLayer({
  map: mapInstance,
  items: computed(() => context.items),
  days: computed(() => context.days),
  activeDayId,
  onSelect: ({ item, day }) => {
    selectedItem.value = item
    selectedDay.value = day
    activePoiId.value = null
    selectedPoiView.value = null
    selectedStreetLevel.value = null
    selectedRoute.value = null
  },
})

usePoiLayer({
  map: mapInstance,
  pins: visiblePoiPins,
  activePinId: activePoiId,
  onSelect: ({ pin }) => {
    activePoiId.value = pin.id
    selectedPoiView.value = pinStore.getPinView(pin.id)
    selectedItem.value = null
    selectedDay.value = null
    selectedStreetLevel.value = null
    selectedRoute.value = null
  },
})
</script>

<template>
  <div
    class="relative h-full min-h-0 overflow-hidden rounded-[inherit] bg-slate-950"
  >
    <MapCanvas
      :trip-key="tripKey"
      :fit-coordinates="fitCoordinates"
      aria-label="Trip planning map"
      @ready="handleMapReady"
    />

    <OfflineBanner
      :visible="!mapCore.isOnline || (usesArchive && !hasOfflineRegion)"
      :has-offline-region="hasOfflineRegion"
    />

    <div
      class="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-slate-950/85 to-transparent"
    />

    <MapLayerControl
      :poi-enabled="poiEnabled"
      :heatmap-enabled="heatmapEnabled"
      :heatmap-mode="heatmapMode"
      :street-level-enabled="streetLevelEnabled"
      :search-query="searchQuery"
      :selected-category="selectedCategory"
      :disabled="tripKey === null || mapInstance === null || pinStore.promoting"
      @update:poi-enabled="poiEnabled = $event"
      @update:heatmap-enabled="heatmapEnabled = $event"
      @update:heatmap-mode="heatmapMode = $event"
      @update:street-level-enabled="streetLevelEnabled = $event"
      @update:search-query="searchQuery = $event"
      @update:selected-category="selectedCategory = $event"
      @search="handlePoiSearch"
      @clear="clearPoiSearch"
    />

    <div class="pointer-events-none absolute left-4 top-4 z-10 max-w-sm">
      <div
        class="rounded-[1.4rem] border border-white/10 bg-slate-950/78 px-4 py-3 text-white shadow-xl backdrop-blur"
      >
        <p
          class="text-[11px] font-semibold uppercase tracking-[0.26em] text-sky-200/80"
        >
          Live Map
        </p>
        <h3 class="mt-2 text-lg font-semibold text-white">
          {{ tripTitle }}
        </h3>
        <p class="mt-1 text-sm leading-6 text-slate-200/85">
          {{ helperCopy }}
        </p>
      </div>
    </div>

    <div
      v-if="shouldShowPoiStatus"
      class="pointer-events-none absolute right-4 top-[17.25rem] z-20 w-[min(92vw,22rem)] rounded-[1.2rem] border border-white/10 bg-slate-950/82 px-4 py-3 text-sm text-slate-200 shadow-xl backdrop-blur"
    >
      <p
        class="text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-200/75"
      >
        Discovery
      </p>
      <p class="mt-1 leading-6">
        {{ poiStatusCopy }}
      </p>
    </div>

    <div
      v-if="shouldShowHeatmapStatus"
      :class="[
        'pointer-events-none absolute right-4 z-20 w-[min(92vw,22rem)] rounded-[1.2rem] border border-white/10 bg-slate-950/82 px-4 py-3 text-sm text-slate-200 shadow-xl backdrop-blur',
        heatmapStatusTopClass,
      ]"
    >
      <p
        class="text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-200/75"
      >
        {{ heatmapModeLabel }} Heatmap
      </p>
      <p class="mt-1 leading-6">
        {{ heatmapStatusCopy }}
      </p>
    </div>

    <div
      v-if="shouldShowStreetLevelStatus"
      :class="[
        'pointer-events-none absolute right-4 z-20 w-[min(92vw,22rem)] rounded-[1.2rem] border border-white/10 bg-slate-950/82 px-4 py-3 text-sm text-slate-200 shadow-xl backdrop-blur',
        streetLevelStatusTopClass,
      ]"
    >
      <p
        class="text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-200/75"
      >
        Street Level
      </p>
      <p class="mt-1 leading-6">
        {{ streetLevelStatusCopy }}
      </p>
    </div>

    <div
      v-if="selectedRoute"
      class="pointer-events-none absolute inset-x-4 bottom-24 z-10 rounded-[1.4rem] border border-sky-300/20 bg-slate-950/84 px-4 py-3 text-sm text-slate-100 shadow-xl backdrop-blur"
    >
      <p
        class="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-200/80"
      >
        Route Thread
      </p>
      <p class="mt-1 font-semibold text-white">
        {{ selectedRoute.mode }} ·
        {{ formatDistance(selectedRoute.distance_m) }} ·
        {{ formatDuration(selectedRoute.duration_s) }}
      </p>
      <p class="mt-1 text-slate-300">
        {{ selectedRouteDayLabel }}
        <span v-if="selectedRoute.stale"> · stale</span>
        <span v-else-if="selectedRoute.is_fallback"> · fallback line</span>
      </p>
    </div>

    <div
      v-if="context.days.length > 0"
      class="absolute inset-x-4 bottom-4 z-10 flex justify-center"
    >
      <DayChipBar
        :days="context.days"
        :active-day-id="activeDayId"
        @select-day="activeDayId = $event"
      />
    </div>

    <div
      class="absolute inset-x-4 bottom-24 z-20 md:left-auto md:right-4 md:w-[24rem]"
    >
      <PinBottomSheet
        :visible="selectedPinVisible"
        :item="selectedItem"
        :day="selectedDay"
        :pin-view="selectedPoiView"
        :days="context.days"
        :active-day-id="activeDayId"
        :is-online="mapCore.isOnline"
        :promoting="pinStore.promoting"
        @close="closePinSheet"
        @add-to-day="handleAddPoiToDay"
      />
    </div>

    <div
      class="absolute inset-x-4 bottom-24 z-20 md:left-4 md:right-auto md:w-[24rem]"
    >
      <StreetLevelViewerPanel
        :visible="selectedStreetLevel !== null"
        :selection="selectedStreetLevel"
        :status="streetLevelStatusValue"
        :online="mapCore.isOnline"
        :error="streetLevelErrorValue"
        @close="selectedStreetLevel = null"
        @open-web="openExternalUrl"
      />
    </div>

    <div
      v-if="needsTileConsent"
      class="absolute inset-x-4 bottom-24 z-10 rounded-[1.5rem] border border-sky-300/20 bg-slate-950/88 px-4 py-3 text-sm leading-6 text-slate-200 shadow-xl backdrop-blur"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p>
          Download this trip's PMTiles region now to keep the map available
          offline later.
        </p>
        <button
          type="button"
          class="rounded-full bg-sky-400 px-4 py-2 font-medium text-slate-950 transition-colors hover:bg-sky-300"
          @click="downloadTiles"
        >
          Download Tiles
        </button>
      </div>
      <p v-if="tileManager.currentError" class="mt-2 text-rose-200">
        {{ tileManager.currentError }}
      </p>
    </div>

    <div
      v-if="mappedStopCount === 0"
      class="absolute inset-x-4 bottom-4 z-10 rounded-[1.5rem] border border-dashed border-white/15 bg-slate-950/84 px-4 py-3 text-sm leading-6 text-slate-200 shadow-lg backdrop-blur"
    >
      This surface is ready for itinerary markers, route threads, and discovery
      pins. Add coordinates to itinerary items or destinations to anchor the
      viewport.
    </div>
  </div>
</template>
