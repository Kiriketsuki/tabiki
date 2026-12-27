<script setup lang="ts">
import { cameraDuration } from '@/shared/motion'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import {
  computed,
  inject,
  markRaw,
  nextTick,
  onUnmounted,
  ref,
  shallowRef,
  watch,
} from 'vue'
import { Marker as MapLibreMarker, type Map as MapLibreMap } from 'maplibre-gl'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type {
  PersistedDay,
  PersistedDestination,
} from '@/domains/trip/models/persisted'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useRouteLayerStore } from '@/domains/route/stores/route-layer-store'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import {
  useMapCoreStore,
  type MapCorner,
} from '@/domains/map/stores/use-map-core'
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
import { usePinStore, type PinView } from '@/domains/map/stores/use-pin-store'
import {
  usePoiSearch,
  type PoiSearchSubmission,
} from '@/domains/map/composables/use-poi-search'
import {
  CLUSTER_LAYER_ID,
  POI_LAYER_ID,
  ROUTE_LAYER_IDS,
  STOP_LAYER_ID,
  STREET_LEVEL_LAYER_ID,
} from '@/domains/map/utils/layer-ids'
import { findTapTarget, type ScreenPoint } from '@/domains/map/utils/tap-target'
import {
  offsetAboveGroup,
  visibleStopGroups,
} from '@/domains/map/utils/stop-groups'
import { haversineKm, formatDistanceM } from '@/domains/map/utils/geo'
import type { HeatmapMode } from '@/domains/map/workers/heatmap.worker'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { PERSON_MOVE } from '@/domains/map/utils/person-move'
import MapCanvas from '@/domains/map/components/MapCanvas.vue'
import DayChipBar from '@/domains/map/components/DayChipBar.vue'
import MapLayerControl from '@/domains/map/components/MapLayerControl.vue'
import { createSteppedZoom } from '@/domains/map/composables/use-stepped-zoom'
import CompassRosette from '@/domains/map/components/CompassRosette.vue'
import OfflineBanner from '@/domains/map/components/OfflineBanner.vue'
import RouteCard from '@/domains/map/components/RouteCard.vue'
import PinBottomSheet from '@/domains/map/components/PinBottomSheet.vue'
import StreetLevelViewerPanel from '@/domains/map/components/StreetLevelViewerPanel.vue'
import MapFirstRunOverlay from '@/domains/map/components/MapFirstRunOverlay.vue'

const props = withDefaults(
  defineProps<{
    tripId?: string | null
    tripName?: string | null
    destinations?: readonly PersistedDestination[]
    tripEndDate?: string | null
    emptyTitle?: string
    emptyCopy?: string
    sheetHeightPx?: number
    /** The part that the trip banner covers, from the top left. */
    coveredCorner?: MapCorner | null
    pinDropActive?: boolean
    guidedDropEnabled?: boolean
    showFirstRunOverlay?: boolean
  }>(),
  {
    tripId: null,
    tripName: null,
    destinations: () => [],
    tripEndDate: null,
    emptyTitle: 'Map workspace',
    emptyCopy:
      'Open a trip with destination coordinates to frame the map automatically.',
    sheetHeightPx: 0,
    coveredCorner: null,
    pinDropActive: false,
    guidedDropEnabled: false,
    showFirstRunOverlay: false,
  },
)

const emit = defineEmits<{
  (e: 'pinDropDestination', coords: { lat: number; lng: number }): void
  (e: 'cancelPinDrop'): void
  (e: 'cardOpenChange', isOpen: boolean): void
}>()

const CATEGORY_LOOKUP: Record<string, readonly string[]> = {
  all: [],
  food: ['food'],
  sights: ['sightseeing', 'culture', 'nature'],
  shopping: ['shopping'],
  transit: ['transport'],
  stay: ['stay'],
}

interface LngLat {
  readonly lng: number
  readonly lat: number
}

/** Keeps a whole pin in view, not only its centre. */
const PIN_CLEARANCE_PX = 20

// The day filter and its gap sit above the trip sheet and hide the map too.
const DAY_FILTER_INSET_PX = 78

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
const archiveUrl = computed(
  () => import.meta.env.VITE_PMTILES_URL?.trim() || '',
)
const usesArchive = computed(
  () => archiveUrl.value.length > 0 && !/\.json($|\?)/i.test(archiveUrl.value),
)
const hasOfflineRegion = computed(() =>
  tileManager.hasCachedTiles(tripKey.value ?? ''),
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

const cardAreaRef = ref<HTMLElement | null>(null)
const mapInstance = shallowRef<MapLibreMap | null>(null)
const steppedZoom = createSteppedZoom()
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
const poiPins = computed(() => pinStore.poiPins)
const visiblePoiPins = computed(() => (poiEnabled.value ? poiPins.value : []))
const poiResultCount = computed(() => visiblePoiPins.value.length)

const mapCenter = computed<{ lat: number; lng: number } | null>(() => {
  void mapViewportVersion.value
  const map = mapInstance.value
  if (!map) return null
  const c = map.getCenter()
  return { lat: c.lat, lng: c.lng }
})

const poiResultRows = computed(() =>
  visiblePoiPins.value.map((pin) => {
    const lat = pin.location.lat ?? 0
    const lng = pin.location.lng ?? 0
    const center = mapCenter.value
    const distance =
      center && pin.location.lat != null && pin.location.lng != null
        ? formatDistanceM(haversineKm(center, { lat, lng }))
        : undefined
    return {
      id: pin.id,
      name:
        pin.poi_data?.name?.trim() ||
        pin.location.name?.trim() ||
        pin.location.address?.trim() ||
        'Place',
      category: pin.poi_data?.categories[0]?.name ?? '',
      lat,
      lng,
      distance,
    }
  }),
)
type MapCard = 'place' | 'route' | 'street-level'

const openCard = computed<MapCard | null>(() => {
  if (selectedItem.value || selectedPoiView.value) return 'place'
  if (selectedRoute.value) return 'route'
  if (selectedStreetLevel.value) return 'street-level'
  return null
})
const isCardOpen = computed(() => openCard.value !== null)

watch(isCardOpen, (isOpen) => emit('cardOpenChange', isOpen))

// An open card takes the space that the sheet and the day filter leave, so the
// map keeps its padding and stays still.
const bottomInsetPx = ref(0)
watch(
  [() => props.sheetHeightPx, () => context.days.length, isCardOpen],
  ([sheetHeightPx, dayCount, isOpen]) => {
    if (isOpen) return
    bottomInsetPx.value =
      sheetHeightPx + (dayCount > 0 ? DAY_FILTER_INSET_PX : 0)
  },
  { immediate: true },
)

const shouldShowPoiStatus = computed(() => pinStore.hasSearched)
const dropModeActive = computed(
  () => props.pinDropActive || props.guidedDropEnabled,
)

const poiStatusCopy = computed(() => {
  if (!poiEnabled.value) {
    return 'POI discovery is hidden. Toggle POI back on to show discovery pins.'
  }

  switch (pinStore.lastSearchState) {
    case 'loading':
      return 'Searching…'
    case 'results':
      if (pinStore.offlineFallbackUsed) {
        return `Offline: ${poiResultCount.value} cached ${poiResultCount.value === 1 ? 'place' : 'places'}`
      }
      return `${poiResultCount.value} ${poiResultCount.value === 1 ? 'place' : 'places'}`
    case 'empty':
      return 'No places match'
    case 'error':
      return 'Search failed — tap to retry'
    default:
      return ''
  }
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

function closeCards(): void {
  selectedItem.value = null
  selectedDay.value = null
  activePoiId.value = null
  selectedPoiView.value = null
  selectedRoute.value = null
  selectedStreetLevel.value = null
}

defineExpose({ closeCards })

function showItemCard(item: PersistedItem, day: PersistedDay | null): void {
  closeCards()
  selectedItem.value = item
  selectedDay.value = day
}

function showPoiCard(pinId: string): void {
  closeCards()
  activePoiId.value = pinId
  selectedPoiView.value = pinStore.getPinView(pinId)
}

const TAP_LAYERS = {
  stops: [STOP_LAYER_ID, CLUSTER_LAYER_ID, POI_LAYER_ID, STREET_LEVEL_LAYER_ID],
  routes: Object.values(ROUTE_LAYER_IDS),
}

// The map reports one tap to each layer below it and to the map itself, in any
// order. A place wins over the route or the street view that lies under it.
let tapHit: 'stop' | 'route' | null = null
let isRepeatedTap = false

interface MapTap {
  readonly point: ScreenPoint
  readonly lngLat: LngLat
  /** The markers of MapLibre read this event on each tap. */
  readonly originalEvent: MouseEvent
}

function handleMapTap(tap: MapTap): void {
  const isRepeated = isRepeatedTap
  queueMicrotask(() => {
    const hit = tapHit
    tapHit = null
    const canRepeat = !isRepeated && hit !== 'stop' && !dropModeActive.value
    if (canRepeat && repeatTapNearby(tap, hit)) return

    if (hit) void keepInSight(tap.lngLat)
    else closeCards()
  })
}

/** A finger is wider than a stop or a route, so a near miss counts as a hit. */
function repeatTapNearby(
  { point, originalEvent }: MapTap,
  hit: 'route' | null,
): boolean {
  const map = mapInstance.value
  if (!map) return false
  const target = findTapTarget(map, point, TAP_LAYERS)
  if (!target || target.kind === hit || isGroupAt(map, point)) return false

  // MapLibre reads a plain point as options, so `project` makes its own point.
  const lngLat = map.unproject([target.point.x, target.point.y])
  isRepeatedTap = true
  map.fire('click', {
    point: map.project(lngLat),
    lngLat,
    originalEvent,
  })
  isRepeatedTap = false
  return true
}

/** A tap on a group of stops already zooms in, so it needs no second tap. */
function isGroupAt(map: MapLibreMap, { x, y }: ScreenPoint): boolean {
  if (!map.getLayer(CLUSTER_LAYER_ID)) return false
  return (
    map.queryRenderedFeatures([x, y], { layers: [CLUSTER_LAYER_ID] }).length > 0
  )
}

/** The rows of the map that stay free, seen from the column of the point. */
function freeRows(pointX: number): { top: number; bottom: number } | null {
  const area = cardAreaRef.value
  const card = area?.querySelector<HTMLElement>(
    `[data-map-card="${openCard.value}"]`,
  )
  if (!area || !card) return null

  const isBesideCard = pointX < area.offsetLeft - PIN_CLEARANCE_PX
  const end = isBesideCard ? area.offsetHeight : card.offsetTop
  const corner = props.coveredCorner
  const isUnderBanner = corner && pointX < corner.rightPx + PIN_CLEARANCE_PX
  const top = (isUnderBanner ? corner.bottomPx : 0) + PIN_CLEARANCE_PX
  return {
    top,
    bottom: Math.max(top, area.offsetTop + end - PIN_CLEARANCE_PX),
  }
}

/** Waits for the card and the smaller sheet, because both decide the free rows. */
async function cardLayout(): Promise<void> {
  await nextTick()
  await nextTick()
}

/** Pans only when the card or the trip banner covers the tapped place. */
async function keepInSight(lngLat: LngLat): Promise<void> {
  await cardLayout()
  const map = mapInstance.value
  if (!map) return
  const point = map.project([lngLat.lng, lngLat.lat])
  const rows = freeRows(point.x)
  if (!rows) return

  const targetY = Math.min(Math.max(point.y, rows.top), rows.bottom)
  if (targetY === point.y) return
  map.panBy([0, point.y - targetY], { duration: cameraDuration('orient') })
}

async function flyToSight(lngLat: LngLat): Promise<void> {
  await cardLayout()
  const map = mapInstance.value
  if (!map) return
  const { clientWidth, clientHeight } = map.getContainer()
  const { top = 0, bottom = 0 } = map.getPadding()
  const rows = freeRows(clientWidth / 2)
  const paddedCenterY = (top + clientHeight - bottom) / 2
  const targetY = rows ? (rows.top + rows.bottom) / 2 : paddedCenterY

  map.flyTo(
    {
      center: [lngLat.lng, lngLat.lat],
      zoom: Math.max(map.getZoom(), 15),
      offset: [0, targetY - paddedCenterY],
      duration: cameraDuration('travel'),
    },
    PERSON_MOVE,
  )
}

function onMoveEnd(): void {
  mapViewportVersion.value += 1
}

function handleMapReady(map: MapLibreMap): void {
  if (mapInstance.value) {
    mapInstance.value.off('moveend', onMoveEnd)
    mapInstance.value.off('click', handleMapTap)
    mapInstance.value.off('idle', liftDestinationMarkers)
  }
  mapInstance.value = markRaw(map)
  map.on('moveend', onMoveEnd)
  map.on('click', handleMapTap)
  map.on('idle', liftDestinationMarkers)
}

// ------- pin-drop mode -------

function handlePinDropClick(e: { lngLat: { lat: number; lng: number } }) {
  emit('pinDropDestination', { lat: e.lngLat.lat, lng: e.lngLat.lng })
}

// ------- pin-drop preview pin (Fix 4) -------

const previewCoords = ref<{ lat: number; lng: number } | null>(null)
const previewMarker = shallowRef<MapLibreMarker | null>(null)

function buildPreviewElement(): HTMLElement {
  const el = document.createElement('div')
  el.className = 'trkip-pin-drop-preview'
  el.setAttribute('aria-hidden', 'true')
  el.dataset.testid = 'pin-drop-preview'
  Object.assign(el.style, {
    width: '18px',
    height: '18px',
    borderRadius: '50% 50% 50% 0',
    transform: 'rotate(-45deg)',
    background: 'var(--color-accent-primary, #2f6fd6)',
    opacity: '0.55',
    border: '2px solid rgba(255,255,255,0.9)',
    boxShadow: '0 2px 4px rgba(0,0,0,0.25)',
    pointerEvents: 'none',
    animation:
      'trkipPinPulse var(--motion-pulse) var(--ease-standard) infinite',
  } as CSSStyleDeclaration)
  return el
}

function onPointerMove(e: { lngLat: { lat: number; lng: number } }): void {
  const next = { lat: e.lngLat.lat, lng: e.lngLat.lng }
  // Imperative update avoids a reactive flush per pixel (mobile perf).
  if (previewMarker.value) {
    previewMarker.value.setLngLat([next.lng, next.lat])
  }
  // Keep previewCoords in sync only when the marker doesn't exist yet,
  // so the creation watcher downstream can build the initial marker.
  if (!previewMarker.value) {
    previewCoords.value = next
  }
}

function onMapDragStart(): void {
  // Hide preview during drag on touch devices so it doesn't follow the map.
  previewCoords.value = null
}

function onMapDragEnd(): void {
  const map = mapInstance.value
  if (!map || !dropModeActive.value) return
  const c = map.getCenter()
  previewCoords.value = { lat: c.lat, lng: c.lng }
}

watch(
  [mapInstance, dropModeActive],
  ([map, isActive]) => {
    if (!map) return

    if (isActive) {
      map.getCanvas().style.cursor = 'crosshair'
      map.on('click', handlePinDropClick)
      map.on('mousemove', onPointerMove)
      map.on('touchmove', onPointerMove)
      map.on('dragstart', onMapDragStart)
      map.on('dragend', onMapDragEnd)
      const c = map.getCenter()
      previewCoords.value = { lat: c.lat, lng: c.lng }
    } else {
      map.getCanvas().style.cursor = ''
      map.off('click', handlePinDropClick)
      map.off('mousemove', onPointerMove)
      map.off('touchmove', onPointerMove)
      map.off('dragstart', onMapDragStart)
      map.off('dragend', onMapDragEnd)
      previewCoords.value = null
    }
  },
  { immediate: true },
)

watch([mapInstance, previewCoords], ([map, coords]) => {
  if (!map) return
  if (!coords) {
    previewMarker.value?.remove()
    previewMarker.value = null
    return
  }
  // onPointerMove updates the marker imperatively when it already exists,
  // so this watcher only needs to handle creation. Coords-without-marker
  // only occurs on (re)activation of pin-drop mode.
  if (!previewMarker.value) {
    previewMarker.value = markRaw(
      new MapLibreMarker({ element: buildPreviewElement(), anchor: 'bottom' })
        .setLngLat([coords.lng, coords.lat])
        .addTo(map),
    )
  }
})

// ------- destination markers (Fix 5) -------

const destinationMarkers = shallowRef<Map<string, MapLibreMarker>>(new Map())

/** A marker stands on top of a group of stops, so its number stays readable. */
function liftDestinationMarkers(): void {
  const map = mapInstance.value
  if (!map) return
  const groups = visibleStopGroups(map)
  for (const marker of destinationMarkers.value.values()) {
    marker.setOffset(offsetAboveGroup(map.project(marker.getLngLat()), groups))
  }
}

function buildDestinationElement(label: string): HTMLElement {
  const el = document.createElement('div')
  el.className = 'trkip-destination-marker'
  el.dataset.testid = 'destination-marker'
  el.setAttribute('role', 'img')
  el.setAttribute('aria-label', label)
  Object.assign(el.style, {
    width: '16px',
    height: '16px',
    borderRadius: '50% 50% 50% 0',
    transform: 'rotate(-45deg)',
    background: 'var(--color-accent-primary, #2f6fd6)',
    border: '2px solid rgba(255,255,255,0.95)',
    boxShadow: '0 2px 4px rgba(0,0,0,0.3)',
    cursor: 'pointer',
  } as CSSStyleDeclaration)
  return el
}

watch(
  [mapInstance, () => props.destinations],
  ([map, destinations]) => {
    if (!map) return
    const existing = destinationMarkers.value
    const next = new Map<string, MapLibreMarker>()
    const list = destinations ?? []

    for (const dest of list) {
      if (!Number.isFinite(dest.lat) || !Number.isFinite(dest.lng)) continue
      const prev = existing.get(dest.id)
      if (prev) {
        prev.setLngLat([dest.lng, dest.lat])
        next.set(dest.id, prev)
        existing.delete(dest.id)
      } else {
        const marker = markRaw(
          new MapLibreMarker({
            element: buildDestinationElement(dest.name),
            anchor: 'bottom',
          })
            .setLngLat([dest.lng, dest.lat])
            .addTo(map),
        )
        next.set(dest.id, marker)
      }
    }

    for (const stale of existing.values()) {
      stale.remove()
    }
    destinationMarkers.value = next
  },
  { immediate: true, deep: true },
)

onUnmounted(() => {
  if (mapInstance.value) {
    mapInstance.value.off('moveend', onMoveEnd)
    mapInstance.value.off('click', handleMapTap)
    mapInstance.value.off('idle', liftDestinationMarkers)
    mapInstance.value.off('click', handlePinDropClick)
    mapInstance.value.off('mousemove', onPointerMove)
    mapInstance.value.off('touchmove', onPointerMove)
    mapInstance.value.off('dragstart', onMapDragStart)
    mapInstance.value.off('dragend', onMapDragEnd)
  }
  previewMarker.value?.remove()
  previewMarker.value = null
  for (const marker of destinationMarkers.value.values()) marker.remove()
  destinationMarkers.value = new Map()
})

function getSearchBbox(): readonly [number, number, number, number] | null {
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

const poiSearch = usePoiSearch({
  pinStore,
  tripId: () => tripKey.value,
  getBbox: getSearchBbox,
  resolveCategories: resolvePoiCategories,
})

async function refreshTripContext(): Promise<void> {
  if (!db) return

  const repository = new TripRepository(db)
  await context.refresh((slug) => repository.findWithEverything(slug))
}

async function handlePoiSearch(
  submission?: PoiSearchSubmission,
): Promise<void> {
  poiEnabled.value = true

  const search: PoiSearchSubmission = submission ?? {
    query: searchQuery.value,
    category: selectedCategory.value,
  }

  try {
    await poiSearch.run(search)
    if (activePoiId.value) {
      selectedPoiView.value = pinStore.getPinView(activePoiId.value)
    }
  } catch {
    // The pin store already exposes a user-facing error string.
  }
}

function clearPoiSearch(): void {
  searchQuery.value = ''
  selectedCategory.value = 'all'
  activePoiId.value = null
  selectedPoiView.value = null
  poiSearch.clear()
}

function handleSelectResult(pinId: string): void {
  const pin = pinStore.getPin(pinId)
  if (!pin) return

  showPoiCard(pin.id)
  const { lat, lng } = pin.location
  if (lat != null && lng != null) void flyToSight({ lat, lng })
}

function handleZoomStep(delta: 1 | -1): void {
  if (!mapInstance.value) return
  steppedZoom(mapInstance.value, delta, cameraDuration('orient'))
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
    showItemCard(
      context.items.find((item) => item.id === result.item.id) ?? result.item,
      dayMap.value.get(dayId) ?? null,
    )
  } catch {
    // The bottom sheet keeps the pin selected so the user can retry.
  }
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
    if (tapHit === 'stop') return
    tapHit = 'stop'
    closeCards()
    selectedStreetLevel.value = selection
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
    return "Street-level photos aren't available — configure in Settings."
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
    closeCards()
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
    if (tapHit) return
    tapHit = 'route'
    closeCards()
    selectedRoute.value = payload
  },
})

useMarkerLayer({
  map: mapInstance,
  items: computed(() => context.items),
  days: computed(() => context.days),
  activeDayId,
  onSelect: ({ item, day }) => {
    tapHit = 'stop'
    showItemCard(item, day)
  },
})

usePoiLayer({
  map: mapInstance,
  pins: visiblePoiPins,
  activePinId: activePoiId,
  onSelect: ({ pin }) => {
    tapHit = 'stop'
    showPoiCard(pin.id)
  },
})
</script>

<template>
  <div
    class="relative h-full min-h-0 overflow-hidden rounded-[inherit] trip-map-surface"
    data-trip-map-surface
    style="background-color: var(--color-bg)"
  >
    <MapCanvas
      :trip-key="tripKey"
      :fit-coordinates="fitCoordinates"
      :bottom-inset-px="bottomInsetPx"
      :covered-corner="coveredCorner"
      aria-label="Trip planning map"
      @ready="handleMapReady"
    />

    <MapFirstRunOverlay
      :visible="showFirstRunOverlay"
      :bottom-offset-px="props.sheetHeightPx"
    />

    <!-- Pin-drop mode banner -->
    <div
      v-if="pinDropActive"
      class="absolute top-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-4 py-2 text-sm shadow-md"
      style="
        border-radius: var(--radius-card);
        background-color: var(--color-surface);
        border: 1px solid var(--color-accent-primary);
        color: var(--color-ink);
        font-family: var(--font-body);
      "
      role="status"
      aria-live="polite"
    >
      <span
        >Tap the map to drop your first destination · <kbd>Esc</kbd> to
        cancel</span
      >
      <button
        type="button"
        class="ml-2 rounded px-2 py-0.5 text-xs font-medium transition-colors"
        style="
          background-color: var(--color-accent-primary);
          color: var(--color-surface);
        "
        aria-label="Cancel pin drop"
        @click="emit('cancelPinDrop')"
      >
        <FieldIcon name="close" /> Cancel
      </button>
    </div>

    <OfflineBanner
      :visible="!mapCore.isOnline || (usesArchive && !hasOfflineRegion)"
      :has-offline-region="hasOfflineRegion"
    />

    <div
      class="trip-map-surface__right-rail"
      :style="{ bottom: `${props.sheetHeightPx + 16}px` }"
      data-testid="trip-map-surface-right-rail"
    >
      <MapLayerControl
        :poi-enabled="poiEnabled"
        :heatmap-enabled="heatmapEnabled"
        :heatmap-mode="heatmapMode"
        :street-level-enabled="streetLevelEnabled"
        :search-query="searchQuery"
        :selected-category="selectedCategory"
        :disabled="
          tripKey === null || mapInstance === null || pinStore.promoting
        "
        :results="poiResultRows"
        :results-loading="pinStore.searching"
        :has-searched="pinStore.hasSearched"
        :last-search-state="pinStore.lastSearchState"
        :suspended="isCardOpen"
        @update:poi-enabled="poiEnabled = $event"
        @update:heatmap-enabled="heatmapEnabled = $event"
        @update:heatmap-mode="heatmapMode = $event"
        @update:street-level-enabled="streetLevelEnabled = $event"
        @update:search-query="searchQuery = $event"
        @update:selected-category="selectedCategory = $event"
        @search="handlePoiSearch"
        @clear="clearPoiSearch"
        @expand="closeCards"
        @select-result="handleSelectResult"
        @zoom-in="handleZoomStep(1)"
        @zoom-out="handleZoomStep(-1)"
      />
      <CompassRosette :map="mapInstance" :size="44" />
    </div>

    <div
      v-if="shouldShowPoiStatus && !isCardOpen"
      class="pointer-events-none absolute right-4 top-[17.25rem] z-20 w-[min(92vw,22rem)] border px-4 py-3 text-sm shadow-[var(--shadow-md)]"
      style="
        border-radius: var(--radius-card);
        border-color: var(--color-border);
        background-color: var(--color-surface);
        color: var(--color-ink);
        font-family: var(--font-body);
      "
    >
      <p
        class="text-[11px] font-semibold uppercase tracking-[0.22em]"
        style="color: var(--color-accent-primary)"
      >
        Discovery
      </p>
      <p class="mt-1 leading-6">
        {{ poiStatusCopy }}
      </p>
    </div>

    <div
      v-if="shouldShowHeatmapStatus && !isCardOpen"
      :class="[
        'pointer-events-none absolute right-4 z-20 w-[min(92vw,22rem)] border px-4 py-3 text-sm shadow-[var(--shadow-md)]',
        heatmapStatusTopClass,
      ]"
      style="
        border-radius: var(--radius-card);
        border-color: var(--color-border);
        background-color: var(--color-surface);
        color: var(--color-ink);
        font-family: var(--font-body);
      "
    >
      <p
        class="text-[11px] font-semibold uppercase tracking-[0.22em]"
        style="color: var(--color-accent-primary)"
      >
        {{ heatmapModeLabel }} Heatmap
      </p>
      <p class="mt-1 leading-6">
        {{ heatmapStatusCopy }}
      </p>
    </div>

    <div
      v-if="shouldShowStreetLevelStatus && !isCardOpen"
      :class="[
        'pointer-events-none absolute right-4 z-20 w-[min(92vw,22rem)] border px-4 py-3 text-sm shadow-[var(--shadow-md)]',
        streetLevelStatusTopClass,
      ]"
      style="
        border-radius: var(--radius-card);
        border-color: var(--color-border);
        background-color: var(--color-surface);
        color: var(--color-ink);
        font-family: var(--font-body);
      "
    >
      <p
        class="text-[11px] font-semibold uppercase tracking-[0.22em]"
        style="color: var(--color-accent-primary)"
      >
        Street Level
      </p>
      <p class="mt-1 leading-6">
        {{ streetLevelStatusCopy }}
      </p>
    </div>

    <div
      v-if="context.days.length > 0 && !showFirstRunOverlay && !isCardOpen"
      class="absolute inset-x-4 z-10 flex justify-center"
      :style="{ bottom: `${props.sheetHeightPx + 16}px` }"
    >
      <DayChipBar
        :days="context.days"
        :active-day-id="activeDayId"
        @select-day="activeDayId = $event"
      />
    </div>

    <!-- One card at a time, between the trip banner and the trip sheet -->
    <div
      ref="cardAreaRef"
      class="trip-map-surface__cards"
      :style="{ bottom: `${props.sheetHeightPx + 16}px` }"
    >
      <PinBottomSheet
        :visible="openCard === 'place'"
        :item="selectedItem"
        :day="selectedDay"
        :pin-view="selectedPoiView"
        :days="context.days"
        :active-day-id="activeDayId"
        :is-online="mapCore.isOnline"
        :promoting="pinStore.promoting"
        @close="closeCards"
        @add-to-day="handleAddPoiToDay"
      />
      <RouteCard :route="selectedRoute" @close="closeCards" />
      <StreetLevelViewerPanel
        :visible="openCard === 'street-level'"
        :selection="selectedStreetLevel"
        :status="streetLevelStatusValue"
        :online="mapCore.isOnline"
        :error="streetLevelErrorValue"
        :mapillary-token="mapillaryToken"
        @close="closeCards"
        @open-web="openExternalUrl"
      />
    </div>
  </div>
</template>

<style>
@keyframes trkipPinPulse {
  0%,
  100% {
    opacity: 0.55;
  }
  50% {
    opacity: 0.85;
  }
}
</style>

<style scoped>
.trip-map-surface__right-rail {
  position: absolute;
  width: min(92vw, 22rem);
  max-width: calc(100% - 32px);
  top: 16px;
  right: 16px;
  bottom: 16px;
  z-index: 22;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 12px;
  pointer-events: none;
  overflow: hidden;
}

/* The cards share one grid cell, so a card that leaves never moves the next one.
   The top keeps the trip banner, the compass and a strip of map in view. */
.trip-map-surface__cards {
  position: absolute;
  top: max(124px, 30%);
  right: 16px;
  left: 16px;
  z-index: 20;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  pointer-events: none;
}

.trip-map-surface__cards > :deep(*) {
  grid-area: 1 / 1;
  align-self: end;
  max-height: 100%;
  overflow-y: auto;
}

@media (min-width: 768px) {
  .trip-map-surface__cards {
    left: auto;
    width: 24rem;
  }
}

/* Anchor north reset above the expandable layer panel. */
.trip-map-surface__right-rail > :deep(.compass-rosette) {
  order: -1;
  flex: none;
}

.trip-map-surface__right-rail > * {
  pointer-events: auto;
}
</style>
