<script setup lang="ts">
import { isPoint, pointOf } from '@/shared/point'
import { cameraDuration } from '@/shared/motion'
import { FULL_MESSAGE, isStorageFull } from '@/shared/db/storage-full'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import {
  computed,
  inject,
  markRaw,
  nextTick,
  onMounted,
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
import { phoneTimeZone } from '@/shared/clock'
import { useNow } from '@/domains/today/composables/use-now'
import { markStops } from '@/domains/today/next-stop'
import { useRouteLayerStore } from '@/domains/route/stores/route-layer-store'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import {
  useMapCoreStore,
  type MapViewportState,
} from '@/domains/map/stores/use-map-core'
import type { SavedMap } from '../services/saved-map'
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
import type { OverpassBbox } from '@/domains/map/services/OverpassClient'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { CITY_ZOOM, comeCloser, isNear } from '@/domains/map/utils/come-closer'
import { isPersonMove, PERSON_MOVE } from '@/domains/map/utils/person-move'
import MapCanvas from '@/domains/map/components/MapCanvas.vue'
import MapLayerControl from '@/domains/map/components/MapLayerControl.vue'
import MapStops from './MapStops.vue'
import { createSteppedZoom } from '@/domains/map/composables/use-stepped-zoom'
import MapMargin from '@/domains/map/components/MapMargin.vue'
import { stripCamera } from '@/domains/map/utils/strip-camera'
import RouteCard from '@/domains/map/components/RouteCard.vue'
import PinBottomSheet from '@/domains/map/components/PinBottomSheet.vue'
import StreetLevelViewerPanel from '@/domains/map/components/StreetLevelViewerPanel.vue'
import MapFirstRunOverlay from '@/domains/map/components/MapFirstRunOverlay.vue'

const props = withDefaults(
  defineProps<{
    tripId?: string | null
    saveLabel?: string
    savedMap?: SavedMap | null
    destinations?: readonly PersistedDestination[]
    emptyTitle?: string
    emptyCopy?: string
    /** The trip sheet and the margin of the map cover this part. */
    sheetHeightPx?: number
    /** A person moved the handle with a key or a drag. */
    sheetHeightChosen?: boolean
    /** The open day of the list. The map shows its stops and its way. */
    shownDayId?: string | null
    /** The day that a person reads while several days are open. The map stays wide. */
    readDayId?: string | null
    /** Only these stops of the day get a number. Without them each stop gets one. */
    nearStopIds?: readonly string[]
    /** The map stands as a strip beside the list of the open day. */
    isStrip?: boolean
    /** The frame is new already, but the map waits hidden with its old size. */
    isHeld?: boolean
    /** The page has its own places for these parts of the map. */
    toolsTarget?: HTMLElement | null
    messagesTarget?: HTMLElement | null
    marginTarget?: HTMLElement | null
    /** The sheet covers the whole map, so its margin says nothing. */
    isCovered?: boolean
    pinDropActive?: boolean
    guidedDropEnabled?: boolean
    showFirstRunOverlay?: boolean
    /** The stop that opens by itself, such as after a tap on the Today map. */
    focusItemId?: string | null
    /** The day that the map shows first, such as today on a travel day. */
    openDayId?: string | null
  }>(),
  {
    tripId: null,
    savedMap: undefined,
    saveLabel: undefined,
    destinations: () => [],
    emptyTitle: 'Map',
    emptyCopy: 'Add a place to see your trip on the map.',
    sheetHeightPx: 0,
    shownDayId: null,
    readDayId: null,
    nearStopIds: undefined,
    isStrip: false,
    isHeld: false,
    toolsTarget: null,
    messagesTarget: null,
    marginTarget: null,
    isCovered: false,
    pinDropActive: false,
    guidedDropEnabled: false,
    showFirstRunOverlay: false,
    focusItemId: null,
    openDayId: null,
  },
)

const emit = defineEmits<{
  (e: 'pinDropDestination', coords: { lat: number; lng: number }): void
  (e: 'open-save'): void
  (e: 'paper', visible: boolean): void
  (e: 'cancelPinDrop'): void
  (e: 'cardOpenChange', isOpen: boolean): void
  (e: 'marginHeight', px: number): void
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

const context = useTripContextStore()
const mapCore = useMapCoreStore()
const routeLayer = useRouteLayerStore()
const pinStore = usePinStore()
const db = inject(DB_KEY, null)

const tripKey = computed(() => props.tripId ?? context.trip?.slug ?? null)
function coordinatesOf(dayId?: string): [number, number][] {
  return context.items.flatMap(({ day_id, location }) => {
    const isWanted = dayId === undefined || day_id === dayId
    return isWanted && isPoint(location) ? [[location.lng, location.lat]] : []
  })
}

/** A day without a place would open an empty map, so it does not count. */
const hasPlace = (dayId: string) => coordinatesOf(dayId).length > 0
const dayOnOpen = ref<string | null>(null)
const fitCoordinates = computed<readonly [number, number][]>(() => {
  if (dayOnOpen.value) return coordinatesOf(dayOnOpen.value)

  const coordinates: [number, number][] = []
  const destinations =
    props.destinations.length > 0 ? props.destinations : context.destinations

  for (const destination of destinations) {
    if (isPoint(destination))
      coordinates.push([destination.lng, destination.lat])
  }

  return [...coordinates, ...coordinatesOf()]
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
const addProblem = ref('')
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
    const { lat, lng } = pin.location
    const center = mapCenter.value
    const distance =
      center && isPoint(pin.location)
        ? formatDistanceM(haversineKm(center, pin.location))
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

// An open card takes the space that the sheet leaves, so the map keeps its
// padding and stays still.
const bottomInsetPx = ref(0)
watch(
  [() => props.sheetHeightPx, isCardOpen, () => props.isHeld],
  ([sheetHeightPx, isOpen, isHeld]) => {
    if (isOpen || isHeld) return
    if (props.sheetHeightChosen) mapCore.endFirstFit()
    bottomInsetPx.value = sheetHeightPx
  },
  { immediate: true },
)

const shouldShowPoiStatus = computed(() => pinStore.hasSearched)
const dropModeActive = computed(
  () => props.pinDropActive || props.guidedDropEnabled,
)
/** A tap on half of the world means no place, so the map comes closer first. */
const isTooFar = computed(() => {
  void mapViewportVersion.value
  const map = mapInstance.value
  return dropModeActive.value && map !== null && !isNear(map, CITY_ZOOM)
})

const poiStatusCopy = computed(() => {
  if (!poiEnabled.value) {
    return 'You turned off the places. Turn on "Places" to see them.'
  }

  switch (pinStore.lastSearchState) {
    case 'loading':
      return 'Searching…'
    case 'results':
      if (pinStore.offlineFallbackUsed) {
        return `No signal. ${poiResultCount.value} ${poiResultCount.value === 1 ? 'place' : 'places'} from your last search.`
      }
      return `${poiResultCount.value} ${poiResultCount.value === 1 ? 'place' : 'places'}`
    case 'empty':
      return 'No places found.'
    case 'offline':
      return 'The search needs a signal.'
    case 'limited':
      return 'Many searches in one minute. Wait a moment.'
    case 'error':
      return 'The search did not work. Try again.'
    default:
      return ''
  }
})

const mapillaryToken = computed(
  () => import.meta.env.VITE_MAPILLARY_TOKEN?.trim() || '',
)
const streetLevelBbox = computed(() => {
  void mapViewportVersion.value
  const area = getSearchBbox()
  // The photo server reads the sides in this order.
  return area && ([area.west, area.south, area.east, area.north] as const)
})

function closeCards(): void {
  addProblem.value = ''
  selectedItem.value = null
  selectedDay.value = null
  activePoiId.value = null
  selectedPoiView.value = null
  selectedRoute.value = null
  selectedStreetLevel.value = null
}

const marginRef = ref<InstanceType<typeof MapMargin> | null>(null)
const saveSpace = computed(() => marginRef.value?.note ?? null)
defineExpose({ closeCards, saveSpace })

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
  const top = PIN_CLEARANCE_PX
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

/** Pans only when the card covers the tapped place. */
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

function onMoveEnd(event?: object): void {
  if (event && isPersonMove(event)) isStripMoved = true
  mapViewportVersion.value += 1
}

function handleMapReady(map: MapLibreMap): void {
  if (mapInstance.value) {
    mapInstance.value.off('moveend', onMoveEnd)
    mapInstance.value.off('click', handleMapTap)
    mapInstance.value.off('idle', liftDestinationMarkers)
  }
  mapInstance.value = markRaw(map)
  // The pin that a person places moves to a new map, too.
  previewMarker.value?.addTo(map)
  map.on('moveend', onMoveEnd)
  map.on('click', handleMapTap)
  map.on('idle', liftDestinationMarkers)
}

// ------- the stop from the address -------

// A person can close the card, so each stop opens only once.
let focusedItemId: string | null = null
watch(
  [() => props.focusItemId, mapInstance, () => context.items],
  ([itemId, map, items]) => {
    if (!itemId || !map || itemId === focusedItemId) return
    const item = items.find((candidate) => candidate.id === itemId)
    const point = pointOf(item?.location)
    if (!item || !point) return
    focusedItemId = itemId
    showItemCard(item, dayMap.value.get(item.day_id) ?? null)
    void flyToSight(point)
  },
)

// ------- pin-drop mode -------

function handlePinDropClick(e: { lngLat: LngLat }) {
  const map = mapInstance.value
  if (map && !isNear(map, CITY_ZOOM)) {
    void map.once('moveend', onMapDragEnd)
    comeCloser(map, e.lngLat)
    return
  }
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
    background: 'var(--paper-pen)',
    opacity: '0.55',
    border: 'var(--paper-frame)',
    borderColor: 'var(--paper-bg)',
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

watch([mapInstance, previewCoords, isTooFar], ([map, coords, isFar]) => {
  if (!map) return
  if (!coords || isFar) {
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
    background: 'var(--paper-pen)',
    border: 'var(--paper-frame)',
    borderColor: 'var(--paper-bg)',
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
      if (!isPoint(dest)) continue
      const prev = existing.get(dest.id)
      if (prev) {
        prev.setLngLat([dest.lng, dest.lat])
        if (!prev.getElement().isConnected) prev.addTo(map)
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

function getSearchBbox(): OverpassBbox | null {
  const bounds = mapInstance.value?.getBounds()
  if (!bounds) return null

  return {
    south: bounds.getSouth(),
    west: bounds.getWest(),
    north: bounds.getNorth(),
    east: bounds.getEast(),
  }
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
  const point = pointOf(pin.location)
  if (point) void flyToSight(point)
}

function handleZoomStep(delta: 1 | -1): void {
  if (!mapInstance.value) return
  steppedZoom(mapInstance.value, delta, cameraDuration('orient'))
}

async function handleAddPoiToDay(dayId: string): Promise<void> {
  const key = tripKey.value
  const pin = selectedPoiView.value?.pin
  if (!key || !pin) return
  addProblem.value = ''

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
  } catch (reason) {
    // The card of another place must not show the problem of this one.
    if (selectedPoiView.value?.pin.id !== pin.id) return
    addProblem.value = isStorageFull(reason)
      ? FULL_MESSAGE
      : 'This place is not in the plan. Try again.'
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
const heatmapStatusCopy = computed(() => {
  if (!heatmapEnabled.value && !heatmap.error.value) {
    return ''
  }

  if (heatmap.error.value) {
    return heatmap.error.value
  }

  if (heatmap.status.value === 'computing') {
    return 'Looking for busy areas…'
  }

  const summary = heatmap.summary.value
  if (!summary) {
    return 'The busy areas are on the map.'
  }

  const { pointCount } = summary
  return `${pointCount} busy ${pointCount === 1 ? 'area' : 'areas'}`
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
const streetLevelStatusCopy = computed(() => {
  if (!streetLevelEnabled.value && !streetLevel.error.value) {
    return ''
  }

  if (!mapCore.isOnline) {
    return 'Street photos need a signal.'
  }

  if (mapillaryToken.value.length === 0) {
    return 'Street photos are not available yet.'
  }

  if (streetLevel.error.value) {
    return streetLevel.error.value
  }

  if (streetLevel.loading.value) {
    return 'Looking for street photos…'
  }

  const pointCount = streetLevel.points.value.length
  return `${pointCount} street ${pointCount === 1 ? 'photo' : 'photos'} here`
})

const messages = computed(() =>
  [
    shouldShowPoiStatus.value && poiStatusCopy.value,
    shouldShowHeatmapStatus.value && heatmapStatusCopy.value,
    shouldShowStreetLevelStatus.value && streetLevelStatusCopy.value,
  ]
    .filter((text): text is string => Boolean(text))
    .map((text) => (/[.…]$/.test(text) ? text : `${text}.`)),
)
/** The room for the messages stays, so a message that goes never moves the map. */
const messageRoom = ref(0)
watch(
  () => messages.value.length,
  (count) => (messageRoom.value = Math.max(messageRoom.value, count)),
  { immediate: true },
)

function openExternalUrl(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer')
}

watch(
  tripKey,
  (key) => {
    const day = props.openDayId
    dayOnOpen.value = day && hasPlace(day) ? day : null
    activeDayId.value = dayOnOpen.value
    // The place that a person looked at yesterday must not hide today.
    if (key && dayOnOpen.value) mapCore.forgetViewport(key)
    closeCards()
    searchQuery.value = ''
    selectedCategory.value = 'all'

    if (!key) return
    void pinStore.loadPins(key).catch(() => null)
  },
  { immediate: true },
)

watch(
  () => props.shownDayId ?? props.readDayId,
  (dayId) => {
    activeDayId.value = dayId && hasPlace(dayId) ? dayId : null
  },
)

// ------- the strip of one day -------

const heldStyle = computed(() => {
  const size = props.isHeld && mapInstance.value?.getCanvas().style
  if (!size) return undefined
  const { width, height } = size
  return { width, height, visibility: 'hidden' as const }
})

const surface = ref<HTMLElement | null>(null)
/** Two stops in one street must not fill the wide map. */
const LARGEST_DAY_ZOOM = 14
let viewOfTrip: MapViewportState | null = null
/** A person who moved the strip keeps that view, also when its size changes. */
let isStripMoved = false

/** The frame changed its shape, and MapLibre notices that only later. */
function fitStrip(map: MapLibreMap, dayId: string): void {
  const box = surface.value
  if (!box) return
  const camera = stripCamera(coordinatesOf(dayId), {
    width: box.clientWidth,
    height: box.clientHeight,
  })
  map.resize()
  if (!camera) return
  const padding = { top: 0, right: 0, bottom: 0, left: 0 }
  map.jumpTo({ ...camera, padding })
}

watch(
  [
    mapInstance,
    () => props.isStrip,
    () => props.shownDayId,
    () => props.readDayId,
  ],
  ([map, isStrip, dayId, readDayId], [, wasStrip]) => {
    if (!map) return
    if (isStrip && dayId) {
      viewOfTrip ??= mapCore.captureViewport()
      isStripMoved = false
      fitStrip(map, dayId)
      return
    }
    if (!dayId && readDayId && hasPlace(readDayId)) {
      viewOfTrip ??= mapCore.captureViewport()
      map.resize()
      // The strip can turn the map, and the wide map always has north above.
      if (wasStrip && viewOfTrip) map.jumpTo(viewOfTrip)
      mapCore.fitToCoordinates(coordinatesOf(readDayId), {
        maxZoom: LARGEST_DAY_ZOOM,
      })
      return
    }
    if (!viewOfTrip) return
    map.resize()
    // A card shows a stop of this day, so the map stays there.
    if (dayId) return
    // A drag in the strip must not replace the place of the whole trip.
    if (mapCore.hasSavedViewport(tripKey.value)) {
      mapCore.saveViewport(viewOfTrip)
    }
    map.jumpTo(viewOfTrip)
    viewOfTrip = null
    if (!mapCore.hasSavedViewport(tripKey.value)) {
      mapCore.fitToCoordinates(coordinatesOf())
    }
  },
  { flush: 'post' },
)

// The handwriting and the late title change the length of the strip.
let stripObserver: ResizeObserver | undefined
onMounted(() => {
  if (!surface.value || typeof ResizeObserver === 'undefined') return
  stripObserver = new ResizeObserver(() => {
    const { value: map } = mapInstance
    if (props.isHeld) return
    if (map && props.isStrip && props.shownDayId && !isStripMoved)
      fitStrip(map, props.shownDayId)
  })
  stripObserver.observe(surface.value)
})
onUnmounted(() => stripObserver?.disconnect())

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

const { dataset } = useRouteLayer({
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

const now = useNow()
const nextItemId = computed(() =>
  context.fullTrip
    ? markStops(context.fullTrip, now.value, phoneTimeZone()).nextId
    : undefined,
)
const { markerCollection } = useMarkerLayer({
  map: mapInstance,
  nextItemId,
  nearItemIds: () => (activeDayId.value ? props.nearStopIds : undefined),
  isPlain: () => props.isStrip,
  items: computed(() => context.items),
  days: computed(() => context.days),
  activeDayId,
  onSelect: ({ item, day }) => {
    tapHit = 'stop'
    showItemCard(item, day)
  },
})

const hasStops = computed(
  () =>
    markerCollection.value.features.length > 0 ||
    dataset.value.tooltipByRouteId.size > 0,
)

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
  <div ref="surface" class="trip-map-surface" data-trip-map-surface>
    <MapCanvas
      :trip-key="tripKey"
      :saved-map="savedMap"
      :fit-coordinates="fitCoordinates"
      :bottom-inset-px="bottomInsetPx"
      :style="heldStyle"
      aria-label="Map of the trip"
      :description="
        hasStops
          ? 'Find a place lists the stops and ways, including each stop in a group.'
          : undefined
      "
      @paper="emit('paper', $event)"
      @ready="handleMapReady"
    />

    <MapFirstRunOverlay
      :visible="showFirstRunOverlay"
      :bottom-offset-px="props.sheetHeightPx"
      :is-far="isTooFar"
    />

    <div
      class="trip-map-surface__sheet"
      :style="{ bottom: `${props.sheetHeightPx}px` }"
    >
      <Teleport :to="messagesTarget" :disabled="!messagesTarget">
        <div class="trip-map-surface__messages">
          <div
            v-if="pinDropActive"
            class="trip-map-surface__message"
            role="status"
            aria-live="polite"
          >
            <span>Tap the map to add your first place</span>
            <PaperButton
              kind="quiet"
              aria-label="Cancel"
              @click="emit('cancelPinDrop')"
            >
              <FieldIcon name="close" /> Cancel
            </PaperButton>
          </div>
          <div
            v-if="messageRoom > 0"
            class="trip-map-surface__lines"
            :class="{ 'trip-map-surface__lines--two': messageRoom > 1 }"
          >
            <p>
              <template v-for="message in messages" :key="message">
                <span>{{ message }}</span
                >{{ ' ' }}
              </template>
            </p>
          </div>
        </div>
      </Teleport>
      <div
        class="trip-map-surface__frame"
        :class="{ 'trip-map-surface__frame--covered': isCovered }"
      >
        <Teleport :to="marginTarget" :disabled="!marginTarget">
          <MapMargin
            ref="marginRef"
            class="trip-map-surface__margin"
            :class="{ 'trip-map-surface__margin--below': !marginTarget }"
            :map="mapInstance ?? (mapCore.isOnline ? undefined : null)"
            @height="emit('marginHeight', $event)"
          />
        </Teleport>
      </div>
    </div>

    <Teleport :to="toolsTarget" :disabled="!toolsTarget">
      <div
        class="trip-map-surface__right-rail"
        data-testid="trip-map-surface-right-rail"
      >
        <MapLayerControl
          :save-label="saveLabel"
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
          @open-save="emit('open-save')"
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
        >
          <MapStops
            v-if="hasStops"
            :markers="markerCollection.features"
            :dataset="dataset"
            :items="context.items"
          />
        </MapLayerControl>
      </div>
    </Teleport>

    <!-- One card at a time, above the margin of the map -->
    <div
      ref="cardAreaRef"
      class="trip-map-surface__cards"
      :style="{ '--above-sheet': `${props.sheetHeightPx + 16}px` }"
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
        :problem="addProblem"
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

/* The open tools take the space of the map and leave the title in sight. */
.trip-map-surface__right-rail:has(> .map-tools-panel) {
  position: absolute;
  inset-block-start: 100%;
  inset-inline: var(--paper-margin);
  z-index: 22;
  display: flex;
  justify-content: end;
  height: var(--stage-height, 100%);
  pointer-events: none;
}
</style>

<style scoped>
.trip-map-surface {
  overflow: hidden;
  background: var(--paper-panel);
}

/* The double line of a printed map. The map lies inside it. */
.trip-map-surface__sheet {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  pointer-events: none;
}

.trip-map-surface__frame {
  position: relative;
  flex: 1;
  min-height: 0;
  border: var(--paper-frame);
}

.trip-map-surface__frame::before,
.trip-map-surface__frame::after {
  content: '';
  position: absolute;
  border: var(--paper-line);
}

.trip-map-surface__frame::before {
  inset: 0;
  border-color: var(--paper-bg);
}

.trip-map-surface__frame::after {
  inset: calc(var(--paper-unit) / 4);
  border-color: var(--paper-quiet);
}

/* The edge of the canvas lies under the frame. Draw the focus on the paper. */
.trip-map-surface:has(canvas:focus-visible) .trip-map-surface__frame {
  box-shadow: inset 0 0 0 var(--paper-gap) var(--paper-bg);
  outline: var(--paper-focus);
  outline-offset: calc(-1 * var(--paper-gap));
}

.trip-map-surface__frame--covered {
  visibility: hidden;
}

.trip-map-surface__margin {
  pointer-events: auto;
}

/* The margin starts below the outer line and keeps the edges of the frame. */
.trip-map-surface__margin--below {
  position: absolute;
  inset-block-start: calc(100% + var(--paper-unit) / 2);
  inset-inline: calc(var(--paper-unit) / -2);
  /* The handle of the trip sheet stands here. */
  padding-inline-start: calc(var(--paper-hit) + var(--paper-gap));
}

/* The messages stand above the frame and take their line from the map. */
.trip-map-surface__messages {
  flex: none;
  background: var(--paper-bg);
  pointer-events: auto;
}

/* One or two lines of small text. */
.trip-map-surface__lines {
  min-block-size: calc(var(--paper-section) + var(--paper-unit));
  padding-block: var(--paper-unit);
  font: var(--paper-small);
}

.trip-map-surface__lines--two {
  min-block-size: var(--paper-hit);
}

.trip-map-surface__message {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--paper-margin);
  padding-block: var(--paper-unit);
  font: var(--paper-small);
}

/* The cards share one grid cell, so a card that leaves never moves the next one.
   The top keeps a strip of the map in view. */
.trip-map-surface__cards {
  position: absolute;
  inset-block-start: var(--map-card-start, 30%);
  inset-block-end: var(--map-card-end, var(--above-sheet));
  inset-inline: var(--paper-margin);
  z-index: 20;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, calc(8 * var(--paper-hit)));
  justify-content: end;
  pointer-events: none;
}

.trip-map-surface__cards > :deep(*) {
  grid-area: 1 / 1;
  align-self: end;
  max-height: 100%;
  overflow-y: auto;
}
</style>
