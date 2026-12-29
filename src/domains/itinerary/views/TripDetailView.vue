<script setup lang="ts">
import NoMapNote from '@/domains/map/components/NoMapNote.vue'
import { cannotDrawMaps, checkDrawing } from '@/domains/map/utils/can-draw'
import { whenWords } from '@/domains/booking/services/ticket-words'
import {
  PlainError,
  plainReason,
} from '@/domains/trip-data/services/plain-error'
import {
  isSamePlace,
  NOTHING_READ,
  type ReadingPlace,
} from '../composables/use-reading-place'
import { afterPaint } from '@/shared/after-paint'
import { storageAdvice } from '@/shared/db/storage-full'
import { prefersReducedMotion } from '@/shared/motion'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { tabByKey } from '@/shared/ui/paper/tab-keys'
import {
  computed,
  defineAsyncComponent,
  inject,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  watch,
} from 'vue'
import {
  isNavigationFailure,
  NavigationFailureType,
  useRoute,
  useRouter,
} from 'vue-router'
import { readShareConfig } from '@/domains/sharing/share-config'
import FollowedTripSpace from '@/domains/sharing/components/FollowedTripSpace.vue'
import { useFollowedChanges } from '@/domains/sharing/followed-changes'
import TryToday from '@/domains/today/components/TryToday.vue'
import LostTripLine from '@/domains/trip-data/components/LostTripLine.vue'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import TripMissing from '@/domains/trip/components/TripMissing.vue'
import { isExampleTripId } from '@/domains/trip/example-trip'
import { TRIP_NOT_FOUND, type MissingReason } from '@/domains/trip/missing-trip'
import { provideTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { DayRepository } from '@/domains/trip/repositories/DayRepository'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import {
  usePreferencesStore,
  type SheetDetent,
} from '@/shared/stores/preferences-store'
import { openParts } from '@/shared/top-part'
import { clock, phoneTimeZone } from '@/shared/clock'
import { logger } from '@/shared/logger'
import { findToday } from '@/domains/today/time-zones'
import { findNextBooking } from '@/domains/today/next-booking'
import { markStops } from '@/domains/today/next-stop'
import { useNow } from '@/domains/today/composables/use-now'
import { PaperMessage } from '@/shared/ui/paper'
import { isPoint } from '@/shared/point'
import {
  provideDayMap,
  type DayMapSpace,
} from '@/domains/itinerary/composables/use-day-map'
import { useDayExpansion } from '@/domains/itinerary/composables/use-day-expansion'
import { tripDatesWords } from '@/shared/date-words'
import {
  changeTrip,
  type TripEdits,
  type TripHead,
} from '@/domains/itinerary/services/change-trip'
import {
  findDoubleDates,
  holdsText,
} from '@/domains/itinerary/services/plan-days'
import {
  findOutOfRangeDayNumbers,
  scaffoldDays,
  MissingDaysError,
} from '@/domains/itinerary/services/scaffoldDays'
import { useGuidedMode } from '@/domains/itinerary/composables/use-guided-mode'
import { useTripViewportStore } from '@/domains/itinerary/stores/trip-viewport-store'
import { useRouteLayerStore } from '@/domains/route/stores/route-layer-store'
import { usePinDropStore } from '@/domains/map/stores/use-pin-drop-store'
import { usePinStore } from '@/domains/map/stores/use-pin-store'
import TripMapSave from '@/domains/map/components/TripMapSave.vue'
import TripMapSurface from '@/domains/map/components/TripMapSurface.vue'
import UnscheduledChip from '../components/UnscheduledChip.vue'
import SheetPlanTab from '../components/SheetPlanTab.vue'
import SheetBookingsTab, {
  type SheetBookingRow,
} from '../components/SheetBookingsTab.vue'
import SheetBudgetTab, {
  type BudgetCategory,
} from '../components/SheetBudgetTab.vue'
import ItemModal from '../components/ItemModal.vue'
import NewTripModal from '@/domains/trip/components/NewTripModal.vue'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'
import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import {
  addTripDay,
  findRemovableDays,
  removeEmptyDays,
} from '@/domains/itinerary/services/day-actions'
import {
  sheetBucketForHeight,
  sheetHeightForBucket,
  startSheetHeight,
} from '@/domains/itinerary/utils/sheet-height'

// A build with no server has no sharing, so it does not load the code either.
const TripShareRow = readShareConfig()
  ? defineAsyncComponent(
      () => import('@/domains/sharing/components/TripShareRow.vue'),
    )
  : null
const RemoveFollowedTrip = defineAsyncComponent(
  () => import('@/domains/sharing/components/RemoveFollowedTrip.vue'),
)
const ExampleTripRow = defineAsyncComponent(
  () => import('@/domains/trip/components/ExampleTripRow.vue'),
)
const FollowedTripRow = defineAsyncComponent({
  loader: () => import('@/domains/sharing/components/FollowedTripRow.vue'),
  loadingComponent: FollowedTripSpace,
  delay: 0,
})

type SheetTab = 'plan' | 'bookings' | 'budget'
type AddDayResult = 'added' | 'missing-dates' | 'error'

const route = useRoute()
checkDrawing()
const router = useRouter()
const context = useTripContextStore()
provideTripReadOnly(computed(() => context.readOnly))
const preferences = usePreferencesStore()
const viewport = useTripViewportStore()
const routeLayer = useRouteLayerStore()
const pinDrop = usePinDropStore()
const pinStore = usePinStore()
const { isGuidedMode, markFirstTripComplete } = useGuidedMode()

const slug = Array.isArray(route.params.slug)
  ? route.params.slug[0]
  : route.params.slug

const db = inject(DB_KEY)
const scaffoldedDayNumbers = ref<number[]>([])
const sheetBodyRef = ref<HTMLElement | null>(null)
const scaffoldError = ref<string | null>(null)
const assignPinError = ref<string | null>(null)
const assigningPinId = ref<string | null>(null)
const savingPinDrop = ref(false)

function parseScaffoldedDayNumbers(queryValue: unknown): number[] {
  const raw = Array.isArray(queryValue) ? queryValue[0] : queryValue
  if (typeof raw !== 'string' || raw.length === 0) {
    return []
  }

  return raw
    .split(',')
    .map((value) => Number.parseInt(value, 10))
    .filter((value) => Number.isInteger(value) && value > 0)
}

function mergeScaffoldedDayNumbers(dayNumbers: readonly number[]): void {
  if (dayNumbers.length === 0) {
    return
  }

  scaffoldedDayNumbers.value = Array.from(
    new Set([...scaffoldedDayNumbers.value, ...dayNumbers]),
  ).sort((left, right) => left - right)
}

function clearScaffoldedQuery(): void {
  if (route.query.scaffolded == null) {
    return
  }

  const nextQuery = { ...route.query }
  delete nextQuery.scaffolded
  void router.replace({ path: route.path, query: nextQuery })
}

async function refreshTripContext(): Promise<void> {
  if (!db) {
    return
  }

  const tripRepository = new TripRepository(db)
  await context.refresh((currentSlug) =>
    tripRepository.findWithEverything(currentSlug),
  )
}

const goneBecause = ref<'stopped' | 'removed'>()
useFollowedChanges((tripId, change) => {
  if (tripId !== slug) return
  if (change === 'updated') {
    void refreshTripContext()
    return
  }
  // The first reason stays, because a later check only finds that the trip is gone.
  goneBecause.value ??= change
  routeLayer.stop()
  context.clear()
})

const isExample = computed(() => isExampleTripId(context.trip?.id ?? ''))
const missingBecause = computed<MissingReason | undefined>(() => {
  if (goneBecause.value) return goneBecause.value
  if (!context.error) return undefined
  return context.error === TRIP_NOT_FOUND ? 'missing' : 'unreadable'
})

async function runScaffoldRepair(message: string): Promise<void> {
  if (!db || !context.trip || context.readOnly) {
    return
  }

  scaffoldError.value = null

  try {
    const scaffoldResult = await scaffoldDays(
      {
        tripId: context.trip.id,
        startDate: context.trip.start_date,
        endDate: context.trip.end_date,
      },
      new DayRepository(db),
    )

    mergeScaffoldedDayNumbers(scaffoldResult.createdDayNumbers)

    if (scaffoldResult.changed) {
      await refreshTripContext()
    }
  } catch (error) {
    if (error instanceof PlainError) {
      scaffoldError.value = error.message
      return
    }
    const advice = storageAdvice(error)
    if (error instanceof MissingDaysError) {
      const dates = new Intl.ListFormat('en-GB').format(error.dates)
      scaffoldError.value =
        (advice ? advice + ' ' : '') +
        `Tabiki could not add ${dates}. Reload to try again.`
    } else scaffoldError.value = advice ?? message
    logger.error('[trip-detail] day scaffold failed', error)
  }
}

onMounted(async () => {
  // Defensive reset — pin-drop is a Pinia singleton and can retain state
  // across HMR / unusual teardown sequences; a fresh view must start clean.
  pinDrop.deactivate()
  mergeScaffoldedDayNumbers(parseScaffoldedDayNumbers(route.query.scaffolded))

  if (!db) {
    await context.loadTrip(slug, () =>
      Promise.reject(new Error('Database not available')),
    )
    clearScaffoldedQuery()
    return
  }

  const repo = new TripRepository(db)
  await context.loadTrip(slug, (s) => repo.findWithEverything(s))
  routeLayer.start({ db, findTrip: (s) => repo.findWithEverything(s) })
  await runScaffoldRepair('Some days are missing. Reload to add them.')
  clearScaffoldedQuery()
})

onUnmounted(() => {
  routeLayer.stop()
  viewport.reset()
  context.clear()
  window.removeEventListener('keydown', handleEscKey)
  if (pinDrop.active) pinDrop.deactivate()
})

// ------- tabs + sheet state -------

const activeTab = ref<SheetTab>(
  (() => {
    const q = route.query.sheet
    if (q === 'bookings' || q === 'budget' || q === 'plan') return q
    return 'plan'
  })(),
)

watch(
  () => route.query.sheet,
  (q) => {
    if (q === 'bookings' || q === 'budget' || q === 'plan') {
      activeTab.value = q
    }
  },
)

const tabs = computed<readonly SheetTab[]>(() =>
  context.hasCosts ? ['plan', 'bookings', 'budget'] : ['plan', 'bookings'],
)

const setTab = async (tab: SheetTab) => {
  const failure = await router.replace({
    path: route.path,
    query: { ...route.query, sheet: tab },
  })
  // The form of the budget can ask first, and the person stays there.
  if (isNavigationFailure(failure, NavigationFailureType.aborted)) return
  activeTab.value = tab
}

async function moveTab(event: KeyboardEvent): Promise<void> {
  const parts = tabs.value
  const index = tabByKey(event, parts.indexOf(activeTab.value), parts.length)
  if (index === undefined || parts[index] === activeTab.value) return
  const group = event.currentTarget as HTMLElement
  await setTab(parts[index])
  await nextTick()
  // A question about unsaved words takes the focus before the tab can change.
  if (
    activeTab.value === parts[index] &&
    group.contains(document.activeElement)
  )
    group.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus()
}

function openBooking(bookingId: string): void {
  void router.push({
    name: 'booking-detail',
    params: { slug, bookingId },
  })
}

// The map and the sheet share the space between the title and the tab bar.
const stageEl = ref<HTMLElement | null>(null)
/** The margin of the map holds its scale, its credits and the handle. */
const MARGIN_ROW_PX = 48
const marginPx = ref(MARGIN_ROW_PX)
const viewportHeight = () =>
  stageEl.value?.clientHeight
    ? Math.max(1, stageEl.value.clientHeight - marginPx.value)
    : window.innerHeight

/** With the map covered, the margin holds only the handle. */
const fullHeight = () =>
  stageEl.value?.clientHeight
    ? Math.max(1, stageEl.value.clientHeight - MARGIN_ROW_PX)
    : window.innerHeight

const sheetBucket = ref<SheetDetent>(preferences.getSheetDetent(slug))
const sheetRestingPx = ref<number>(
  sheetHeightForBucket(sheetBucket.value, viewportHeight()),
)

const remPx = () =>
  Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
/** With very large text on a small phone, the page holds few lines. */
const LOW_PAGE_REM = 20
const isPageLow = ref(false)
const measurePage = () => {
  isPageLow.value = window.innerHeight < LOW_PAGE_REM * remPx()
}

const heightOf = (bucket: SheetDetent): number => {
  if (bucket === 'full') return fullHeight()
  if (bucket === 'peek') return sheetHeightForBucket('peek', viewportHeight())
  const { value: sheet } = sheetEl
  const { value: page } = sheetBodyRef
  return startSheetHeight({
    viewportPx: viewportHeight(),
    fullPx: fullHeight(),
    tabsPx: sheet && page ? sheet.offsetHeight - page.clientHeight : 0,
    remPx: remPx(),
  })
}
/** From the first move on, the sheet keeps the share that the person chose. */
const isHeightChosen = ref(false)

const persistSheetBucket = (next: SheetDetent) => {
  sheetBucket.value = next
  preferences.setSheetDetent(slug, next)
}

let measuredViewHeight = 0
/** The open tools of the map take at most the space below the title. */
const stageHeightPx = ref(0)
/** Under this height a strip of map shows nothing. */
const SMALLEST_MAP_PX = 32
/** The next stop of today needs this height until a person moves the sheet. */
let smallestSheetPx = 0
const fitNextStop = () => {
  if (smallestSheetPx <= sheetRestingPx.value) return
  // A sheet that covers the map takes its whole space, so no empty band stays.
  const coversMap = viewportHeight() - smallestSheetPx < SMALLEST_MAP_PX
  sheetRestingPx.value = coversMap ? fullHeight() : smallestSheetPx
}

/** Only an act of a person moves the sheet slowly. A new fit must not slide. */
const isFitting = ref(true)
let fitFrame = 0
function fitAtOnce(): void {
  isFitting.value = true
  cancelAnimationFrame(fitFrame)
  // Two frames, because the first one still has to draw the new height.
  fitFrame = requestAnimationFrame(() => {
    fitFrame = requestAnimationFrame(() => (isFitting.value = false))
  })
}
onUnmounted(() => cancelAnimationFrame(fitFrame))

let stageResizeObserver: ResizeObserver | null = null

// Keeps the share of the screen that the user chose when the phone rotates.
const refitSheet = () => {
  fitAtOnce()
  measurePage()
  stageHeightPx.value = stageEl.value?.clientHeight ?? 0
  const nextHeight = viewportHeight()
  if (nextHeight === measuredViewHeight) return
  if (sheetBucket.value === 'full' || !isHeightChosen.value) {
    sheetRestingPx.value = heightOf(sheetBucket.value)
  } else if (sheetBucket.value !== 'peek') {
    sheetRestingPx.value = Math.round(
      (sheetRestingPx.value * nextHeight) / measuredViewHeight,
    )
  }
  if (sheetBeforeCard && sheetBeforeCard.bucket !== 'peek') {
    sheetBeforeCard = {
      ...sheetBeforeCard,
      heightPx: Math.round(
        (sheetBeforeCard.heightPx * nextHeight) / measuredViewHeight,
      ),
    }
  }
  measuredViewHeight = nextHeight
  if (sheetBucket.value === 'half') fitNextStop()
}

onMounted(() => {
  fitAtOnce()
  measurePage()
  measuredViewHeight = viewportHeight()
  stageHeightPx.value = stageEl.value?.clientHeight ?? 0
  sheetRestingPx.value = heightOf(sheetBucket.value)
  if (!stageEl.value || typeof ResizeObserver === 'undefined') return
  stageResizeObserver = new ResizeObserver(refitSheet)
  stageResizeObserver.observe(stageEl.value)
})

onUnmounted(() => stageResizeObserver?.disconnect())
// The credits wrap on a small phone, and then the margin needs more lines.
watch(marginPx, refitSheet)

// ------- map cards -------

const offline = ref<InstanceType<typeof TripMapSave> | null>(null)
// The map waits for its saved copy, and the list must not move when it comes.
watch(
  () => offline.value?.lineIsComing,
  (isComing) => {
    if (isComing) marginPx.value = 2 * MARGIN_ROW_PX
  },
)
const paper = ref(false)
const mapSurfaceRef = ref<{
  closeCards?: () => void
  saveSpace?: HTMLElement | null
} | null>(null)
const isMapCardOpen = ref(false)
let sheetBeforeCard: { bucket: SheetDetent; heightPx: number } | null = null

// A map card needs the space, so the sheet waits at its smallest height. The
// stored preference stays, because the person did not choose this height.
const handleCardOpenChange = (isOpen: boolean) => {
  isMapCardOpen.value = isOpen
  if (isOpen && !sheetBeforeCard) {
    sheetBeforeCard = {
      bucket: sheetBucket.value,
      heightPx: sheetRestingPx.value,
    }
    sheetBucket.value = 'peek'
    sheetRestingPx.value = sheetHeightForBucket('peek', viewportHeight())
  } else if (!isOpen && sheetBeforeCard) {
    sheetBucket.value = sheetBeforeCard.bucket
    sheetRestingPx.value = sheetBeforeCard.heightPx
    sheetBeforeCard = null
  }
}

// A person who moves the sheet wants that height, not the one from before.
const keepChosenSheetHeight = () => {
  isHeightChosen.value = true
  smallestSheetPx = 0
  sheetBeforeCard = null
  if (sheetBucket.value !== 'peek') mapSurfaceRef.value?.closeCards?.()
}

const setSheetBucket = (next: SheetDetent) => {
  persistSheetBucket(next)
  keepChosenSheetHeight()
  sheetRestingPx.value = heightOf(next)
}

const todayId = computed<string | null>(() => {
  const { days, items, destinations } = context
  const trip = { days, items, destinations }
  return findToday(trip, clock.now(), phoneTimeZone())?.id ?? null
})

const now = useNow()
const stopMarks = computed(() =>
  context.fullTrip
    ? markStops(context.fullTrip, now.value, phoneTimeZone())
    : undefined,
)

const nextBooking = computed(() =>
  context.fullTrip
    ? findNextBooking(context.fullTrip, now.value, phoneTimeZone())
    : undefined,
)

const focusItemId = computed(() =>
  typeof route.query.stop === 'string' ? route.query.stop : null,
)

const asksForToday = computed(() => route.query.day === 'today')

// On a travel day the plan opens on today, but a link to one stop wins.
const openDayId = computed(() =>
  asksForToday.value || !focusItemId.value ? todayId.value : null,
)

// A person who taps "Plan" on the Today screen must see the day. Any other
// person keeps the height that they gave the sheet.
watch(openDayId, (dayId) => {
  if (dayId && asksForToday.value && sheetBucket.value === 'peek') {
    setSheetBucket('half')
  }
})

// A person who opens or closes days left the next stop, and the map needs room.
const lowerSheet = () => {
  if (smallestSheetPx === 0) return
  smallestSheetPx = 0
  sheetRestingPx.value = heightOf(sheetBucket.value)
}

// The next stop must be in sight on a small phone. The stored height stays.
const raiseSheet = (planPx: number) => {
  if (planPx === 0) return lowerSheet()
  const { value: sheet } = sheetEl
  const { value: page } = sheetBodyRef
  if (!sheet || !page || sheetBucket.value !== 'half') return
  smallestSheetPx = sheet.offsetHeight - page.clientHeight + planPx
  fitNextStop()
}

// ------- the map of an open day -------

const toolsEl = ref<HTMLElement | null>(null)
const messagesEl = ref<HTMLElement | null>(null)

const shownDayId = ref<string | null>(null)
const readingPlace = shallowRef(NOTHING_READ)
/** A new object would make the map draw again, so an equal place changes nothing. */
const handleRead = (place: ReadingPlace) => {
  if (!isSamePlace(place, readingPlace.value)) readingPlace.value = place
}
/** The list of bookings and the budget need the height, so the map waits below. */
const isMapAway = computed(
  () => cannotDrawMaps.value || activeTab.value !== 'plan',
)
/** A day without a place has no way, and a card or a first place needs a wide map. */
const wantedStripId = computed(() => {
  const needsWideMap =
    isMapCardOpen.value || pinDrop.active || guidedDropEnabled.value
  const hasPlace = context.items.some(
    (item) => item.day_id === shownDayId.value && isPoint(item.location),
  )
  return hasPlace && !needsWideMap ? shownDayId.value : null
})
const stripDayId = computed(() =>
  isMapAway.value ? null : wantedStripId.value,
)
const dayMapSpace = provideDayMap(stripDayId)
const stripSpace = computed(() => (stripDayId.value ? dayMapSpace.value : null))

// ------- sheet drag -------

const sheetEl = ref<HTMLElement | null>(null)
const dragStartY = ref<number | null>(null)
const dragStartHeight = ref(0)
const dragCurrentPx = ref<number | null>(null)

const sheetHeightPx = computed(
  () => dragCurrentPx.value ?? sheetRestingPx.value,
)
const sheetHeightRatio = computed(() =>
  Math.min(
    100,
    Math.round((sheetHeightPx.value / Math.max(1, viewportHeight())) * 100),
  ),
)

const onHandlePointerDown = (event: PointerEvent) => {
  if (event.button !== 0 && event.pointerType !== 'touch') return
  dragStartY.value = event.clientY
  dragStartHeight.value = sheetHeightPx.value
  ;(event.target as HTMLElement).setPointerCapture(event.pointerId)
  window.addEventListener('pointermove', onHandlePointerMove)
  window.addEventListener('pointerup', onHandlePointerUp, { once: true })
  window.addEventListener('pointercancel', onHandlePointerUp, { once: true })
}

const onHandlePointerMove = (event: PointerEvent) => {
  if (dragStartY.value == null) return
  const dy = event.clientY - dragStartY.value
  dragCurrentPx.value = Math.max(
    64,
    Math.min(fullHeight(), dragStartHeight.value - dy),
  )
}

const onHandlePointerUp = (event?: PointerEvent) => {
  window.removeEventListener('pointermove', onHandlePointerMove)
  window.removeEventListener('pointercancel', onHandlePointerUp)
  if (event) {
    try {
      ;(event.target as HTMLElement).releasePointerCapture?.(event.pointerId)
    } catch {
      // pointer already released
    }
  }
  if (dragCurrentPx.value != null) {
    const releasedHeight = dragCurrentPx.value
    sheetRestingPx.value = releasedHeight
    persistSheetBucket(sheetBucketForHeight(releasedHeight, viewportHeight()))
    keepChosenSheetHeight()
  }
  dragStartY.value = null
  dragCurrentPx.value = null
}

const isDragging = computed(() => dragStartY.value != null)

const isMapCovered = computed(
  () => viewportHeight() - sheetHeightPx.value < SMALLEST_MAP_PX,
)

// ------- derived data -------

const tripTitle = computed(() => context.trip?.name ?? slug)

const tripRangeLabel = computed(() =>
  tripDatesWords(context.trip?.start_date, context.trip?.end_date),
)

const doubleDates = computed(() => findDoubleDates(context.days))

const outOfRangeDayNumbers = computed(() =>
  findOutOfRangeDayNumbers(
    context.days,
    context.trip?.start_date,
    context.trip?.end_date,
  ),
)

const unscheduledPins = computed(() =>
  context.pins.filter((pin) => pin.source === 'user' && pin.day_id === null),
)

/** A new trip can have a destination already, and still needs its first place. */
const hasNoPlace = computed(
  () => context.items.length === 0 && context.pins.length === 0,
)

const guidedDropEnabled = computed(
  () =>
    isGuidedMode.value &&
    !context.readOnly &&
    context.trip !== null &&
    (context.destinations.length === 0 || hasNoPlace.value),
)

const showFirstRunOverlay = computed(
  () => guidedDropEnabled.value && unscheduledPins.value.length === 0,
)

const displayCurrency = computed(
  () => context.trip?.home_currency ?? preferences.defaultHomeCurrency,
)

/** The budget counts a booking without a currency in its own, so the list does too. */
const unnamedCurrency = computed(
  () => context.fullTrip?.budget_plan?.home_currency ?? displayCurrency.value,
)

const bookingRows = computed<SheetBookingRow[]>(() =>
  context.bookings.map((b) => ({
    id: b.id,
    type: b.type,
    title: b.name,
    meta: b.provider,
    code: b.confirmation_code,
    amount: b.cost_amount ?? 0,
    currency: b.cost_currency || unnamedCurrency.value,
    status: b.status,
    dateLabel: whenWords(b),
  })),
)

const budgetSpent = computed(() =>
  context.bookings.reduce((acc, b) => acc + (b.cost_amount ?? 0), 0),
)

const budgetCategories = computed<BudgetCategory[]>(() => {
  const byType = new Map<string, number>()
  for (const b of context.bookings) {
    byType.set(b.type, (byType.get(b.type) ?? 0) + (b.cost_amount ?? 0))
  }
  const palette: Record<string, string> = {
    flight: 'var(--color-accent-info)',
    lodging: 'var(--color-accent-decorative)',
    transport: 'var(--color-accent-success)',
    activity: 'var(--color-accent-primary)',
  }
  return Array.from(byType.entries()).map(([key, spent]) => ({
    key,
    label: key.charAt(0).toUpperCase() + key.slice(1),
    spent,
    color: palette[key] ?? 'var(--color-accent-primary)',
  }))
})

// ------- the map while another tab is open -------

// The strip stays a strip while a person looks at another tab. So the map keeps
// its place and its zoom, and nothing moves when the person comes back.
const isStripKept = ref(false)
/** Another tab opens at once. Only a person or a card moves the sheet slowly. */
const isTabChanging = ref(false)
watch(
  stripSpace,
  (space, before) => {
    if (space) isStripKept.value = false
    else if (before && isMapAway.value) isStripKept.value = true
  },
  { flush: 'sync' },
)

/** Where the map is, the day that it shows, and the stops with a number. */
const mapSpace = shallowRef<DayMapSpace | null>(null)
const mapDayId = ref<string | null>(null)
const mapReading = shallowRef(NOTHING_READ)
/** The map left a day, and it draws its wide picture after the list. */
const isMapHeld = ref(false)
let stopMapEntry = (): void => {}
// The map draws its first picture slowly, and the browser shows the stops only
// together with it. So the open day gets on the screen first, and the map enters
// its frame after that. The place of the reader never keeps the list waiting.
watch(
  [stripSpace, shownDayId, readingPlace],
  (_now, [spaceBefore, dayBefore]) => {
    const enter = () => {
      mapSpace.value = stripSpace.value
      mapDayId.value = shownDayId.value
      mapReading.value = readingPlace.value
      isMapHeld.value = false
    }
    stopMapEntry()
    // The day is known a moment before its frame is on the page.
    const isEntering = stripDayId.value !== null && mapSpace.value === null
    const isReading =
      stripSpace.value === spaceBefore && shownDayId.value === dayBefore
    // A card also needs the wide map, but it moves the map at once.
    const isLeaving =
      isMapHeld.value ||
      (mapSpace.value !== null &&
        mapSpace.value !== stripSpace.value &&
        mapDayId.value !== shownDayId.value)
    const canWait = isEntering || isReading || isLeaving
    const isAtOnce = isTabChanging.value || isMapAway.value
    if (!canWait || !mapSurfaceRef.value || isAtOnce) {
      return enter()
    }
    if (isLeaving) {
      isMapHeld.value = true
      mapSpace.value = null
    }
    stopMapEntry = afterPaint(enter)
  },
  { flush: 'sync' },
)
onUnmounted(() => stopMapEntry())

const isStrip = computed(
  () =>
    mapSpace.value !== null ||
    (isStripKept.value && wantedStripId.value !== null),
)

const dayExpansion = useDayExpansion()
let planTopPx = 0
watch(activeTab, async (tab, before) => {
  const { value: page } = sheetBodyRef
  if (before === 'plan') planTopPx = page?.scrollTop ?? 0
  if (tab !== 'plan') mapSurfaceRef.value?.closeCards?.()
  isTabChanging.value = true
  // The map moves back beside its day in the second update.
  await nextTick()
  await nextTick()
  await nextTick()
  if (activeTab.value !== tab) return
  isTabChanging.value = false
  if (tab === 'plan') isStripKept.value = false
  page?.scrollTo?.({
    top: tab === 'plan' ? planTopPx : 0,
    behavior: 'instant',
  })
})

// ------- item modal -------

const showModal = ref(false)
const modalItem = ref<PersistedItem | null>(null)
const modalDayId = ref<string | null>(null)
const modalMode = ref<'view' | 'create'>('view')

const handleCreateItem = (dayId: string) => {
  modalItem.value = null
  modalDayId.value = dayId
  modalMode.value = 'create'
  showModal.value = true
}

const handleSelectItem = (item: PersistedItem) => {
  modalItem.value = item
  modalDayId.value = item.day_id
  modalMode.value = 'view'
  showModal.value = true
}

const closeModal = () => {
  modalItem.value = null
  modalDayId.value = null
  modalMode.value = 'view'
  showModal.value = false
}

// "Stop" in the menu of the tab bar can come from another page of this trip.
watch(
  () => route.query.add === 'stop' && context.trip?.slug === slug,
  (isAsked) => {
    if (!isAsked) return
    // The form opens once, and not again after a step back or a new load.
    const query = { ...route.query }
    delete query.add
    void router.replace({ path: route.path, query })
    const day = shownDayId.value ?? todayId.value ?? context.days[0]?.id
    if (day && !context.readOnly) handleCreateItem(day)
  },
  { immediate: true },
)

// ------- planning helpers -------

const hasNameAndDates = computed(() => {
  const t = context.trip
  if (!t) return false
  const name = t.name?.trim()
  const start = t.start_date
  const end = t.end_date
  if (!name || !start || !end) return false
  return start <= end
})

const pinDropError = ref<string | null>(null)
const addDayError = ref<string | null>(null)

function scrollPlanToUnscheduled(): void {
  const anchor = sheetBodyRef.value?.querySelector(
    '[data-unscheduled-swimlane]',
  )
  if (!(anchor instanceof HTMLElement)) {
    return
  }

  anchor.scrollIntoView({
    behavior: prefersReducedMotion() ? 'instant' : 'smooth',
    block: 'start',
  })
}

async function handleOpenUnscheduled(): Promise<void> {
  await setTab('plan')
  if (sheetBucket.value === 'peek') {
    setSheetBucket('half')
  }
  await nextTick()
  scrollPlanToUnscheduled()
}

const getNextDayDate = (
  existingDays: readonly PersistedDay[],
  tripStartDate?: string,
): string => {
  if (existingDays.length === 0) {
    if (!tripStartDate) {
      throw new Error('Trip start date is required to create the first day')
    }
    return tripStartDate
  }

  const latestDate = existingDays
    .map((day) => day.date)
    .sort()
    .at(-1)
  if (!latestDate) {
    throw new Error('Existing days must include a date')
  }

  return addDaysISO(latestDate, 1)
}

const buildNextDay = (
  tripId: string,
  date: string,
  dayNumber: number,
  id: string,
): PersistedDay => ({
  id,
  trip_id: tripId,
  format_version: '1.0',
  date,
  day_number: dayNumber,
  body: '',
})

const reportAddDayError = (message: string, error: unknown): AddDayResult => {
  addDayError.value = plainReason(error, message)
  return 'error'
}

// A save can take seconds, and the store is shared. A person can open another
// trip before it ends, so each change keeps the trip of its tap.
const isOnScreen = (tripId: string) => context.trip?.id === tripId

const addOneDay = async (tripId?: string): Promise<AddDayResult> => {
  addDayError.value = null

  if (!db) {
    return reportAddDayError(
      'Tabiki could not add the day. Reload the page.',
      new Error('[add-day] database unavailable'),
    )
  }
  if (!tripId) {
    return reportAddDayError(
      'Tabiki could not add the day. Reload the page.',
      new Error('[add-day] trip unavailable'),
    )
  }

  try {
    // A longer trip gets its new day from the change of the dates.
    const longer = await addTripDay(db, tripId)
    if (longer) {
      if (!isOnScreen(tripId)) return 'added'
      // The dates change now. The read of the whole trip can take seconds.
      await context.patchTrip({ end_date: longer.end_date }, () =>
        Promise.resolve(longer),
      )
      await refreshTripContext()
      return 'added'
    }

    // Only a trip without dates comes here. It gets one more day.
    if (!context.trip || !isOnScreen(tripId)) return 'added'
    const existingDays = context.days
    if (existingDays.length === 0 && !context.trip.start_date) {
      return 'missing-dates'
    }

    const { DayRepository } =
      await import('@/domains/trip/repositories/DayRepository')
    const { generateNanoid } =
      await import('@/lib/trkip-format/ids/generate-id')
    const repo = new DayRepository(db)
    const nextDayNumber = await repo.getNextDayNumber(context.trip.id)
    const nextDate = getNextDayDate(existingDays, context.trip.start_date)

    await repo.create(
      buildNextDay(context.trip.id, nextDate, nextDayNumber, generateNanoid()),
    )

    await refreshTripContext()
    return 'added'
  } catch (err) {
    return reportAddDayError('Tabiki could not add the day. Try again.', err)
  }
}

// One change of the days at a time, so that two quick taps give two days.
let dayQueue: Promise<unknown> = Promise.resolve()
function inTurn<T>(change: () => Promise<T>): Promise<T> {
  const run = dayQueue.then(change)
  dayQueue = run.catch(() => undefined)
  return run
}

const handleAddDay = () => {
  const tripId = context.trip?.id
  return inTurn(() => addOneDay(tripId))
}

const removableDayCount = computed(() => {
  if (!context.trip) return 0
  const withStops = [...context.itemsByDayId]
    .filter(([, items]) => items.length > 0)
    .map(([dayId]) => dayId)
  const withPins = context.pins.flatMap((pin) => pin.day_id ?? [])
  return findRemovableDays(context.trip, context.days, {
    withStops: new Set(withStops),
    withPins: new Set(withPins),
  }).length
})

const handleRemoveEmptyDays = () => {
  const tripId = context.trip?.id
  return inTurn(async () => {
    if (!db || !tripId) return
    addDayError.value = null
    try {
      await removeEmptyDays(db, tripId)
      if (isOnScreen(tripId)) await refreshTripContext()
    } catch (err) {
      addDayError.value =
        storageAdvice(err) ?? 'Tabiki could not remove the day. Try again.'
      logger.error('[remove-day] remove or refresh failed', err)
    }
  })
}

const promptForTripDates = () => {
  if (hasNameAndDates.value) return
  void setTab('plan')
  openEditModal()
}

const handlePlanAddDay = async () => {
  const addDayResult = await handleAddDay()
  if (addDayResult === 'missing-dates') {
    promptForTripDates()
  }
}

// ------- pin-drop mode -------

/** The person made the map large on this visit. A card does that only for itself. */
const isMapLarge = computed(
  () =>
    isHeightChosen.value &&
    sheetBucket.value === 'peek' &&
    !isMapCardOpen.value &&
    !isMapAway.value,
)
/** Escape and a step back end each of these first. */
const closesOnBack = computed(() => pinDrop.active || isMapLarge.value)

const handleEscKey = (e: KeyboardEvent) => {
  // A window or the search over the map closes before the map gets small.
  if (e.key !== 'Escape' || openParts().length > 1) return
  if (pinDrop.active) pinDrop.deactivate()
  else setSheetBucket('half')
}

watch(
  closesOnBack,
  (isActive) => {
    if (isActive) {
      window.addEventListener('keydown', handleEscKey)
    } else {
      window.removeEventListener('keydown', handleEscKey)
    }
  },
  { immediate: true },
)

const handlePinDropDestination = async (coords: {
  lat: number
  lng: number
}) => {
  if (!db || !context.trip || savingPinDrop.value) return
  pinDropError.value = null
  savingPinDrop.value = true

  const { PinRepository } =
    await import('@/domains/map/repositories/PinRepository')
  const { generateNanoid } = await import('@/lib/trkip-format/ids/generate-id')
  const pinRepository = new PinRepository(db)
  const shouldSeedDestination = context.destinations.length === 0
  const nextPinNumber = unscheduledPins.value.length + 1

  try {
    await pinRepository.drop(
      {
        id: generateNanoid(),
        trip_id: context.trip.id,
        source: 'user',
        day_id: null,
        sort_order: null,
        location: {
          lat: coords.lat,
          lng: coords.lng,
          name: `Place ${nextPinNumber}`,
        },
        poi_data: null,
        created_at: '',
        updated_at: '',
      } satisfies PersistedPin,
      shouldSeedDestination,
    )

    await refreshTripContext()

    if (isGuidedMode.value) {
      await setTab('plan')
      setSheetBucket('half')
      await nextTick()
      scrollPlanToUnscheduled()
    }
  } catch (err) {
    pinDropError.value =
      storageAdvice(err) ?? 'Tabiki could not save the place. Try again.'
    logger.error('[pin-drop] user pin create failed', err)
  } finally {
    savingPinDrop.value = false
    pinDrop.deactivate()
  }
}

const handleAssignUnscheduledPin = async (payload: {
  pin: PersistedPin
  dayId: string
}) => {
  if (!context.trip || assigningPinId.value) {
    return
  }

  assignPinError.value = null
  assigningPinId.value = payload.pin.id

  try {
    await pinStore.promotePoiToItinerary({
      tripId: context.trip.id,
      dayId: payload.dayId,
      pin: payload.pin,
    })
    markFirstTripComplete()
    await refreshTripContext()
  } catch (error) {
    assignPinError.value =
      storageAdvice(error) ??
      'Tabiki could not add the place to the day. Try again.'
    logger.error('[unscheduled-pin] promotion failed', error)
  } finally {
    assigningPinId.value = null
  }
}

// ------- edit trip modal -------

const showEditModal = ref(false)

/** The values from the start of the form. The save compares them. */
const editInitialValues = ref<TripHead | null>(null)

/** Something on the days that a move of the trip can take along or leave. */
const hasPlan = computed(
  () =>
    context.items.length > 0 ||
    context.pins.some((pin) => pin.day_id !== null) ||
    context.days.some(holdsText),
)

const editError = ref<string | null>(null)

const openEditModal = () => {
  if (context.trip && !context.readOnly) {
    const { name, start_date, end_date } = context.trip
    editInitialValues.value = { name, start_date, end_date }
    editError.value = null
    showEditModal.value = true
  }
}

function afterDelete() {
  pinStore.forgetTrip(slug)
  void router.replace({ name: 'trips' })
}

const closeEditModal = () => {
  showEditModal.value = false
  editError.value = null
}

const handleEditSubmit = async ({
  move_by: moveBy,
  destinations,
  currency,
  ...payload
}: {
  name: string
  start_date: string
  end_date: string
  move_by?: number
} & TripEdits) => {
  if (!db) {
    editError.value = 'Storage is unavailable. Reload Tabiki.'
    return
  }
  const readFrom = editInitialValues.value
  if (!readFrom) {
    editError.value = 'Tabiki could not save the trip. Open the form again.'
    return
  }
  editError.value = null
  scaffoldError.value = null
  try {
    await context.patchTrip(payload, async (entity) => {
      const changed = await changeTrip(db, entity, readFrom, moveBy, {
        destinations,
        currency,
      })
      mergeScaffoldedDayNumbers(changed.createdDayNumbers)
      return changed.trip
    })
    showEditModal.value = false
    await refreshTripContext()
  } catch (e) {
    editError.value =
      context.error ??
      plainReason(e, 'Tabiki could not save the trip. Try again.')
  }
}
</script>

<template>
  <div
    class="trip-detail"
    :class="{ 'trip-detail--low': isPageLow }"
    :style="{
      '--stage-height': `${stageHeightPx}px`,
      '--map-margin': `${marginPx}px`,
    }"
  >
    <div v-if="context.trip" class="trip-detail__banner">
      <header>
        <h1 class="trip-detail__banner-title tabiki-hand">
          <bdi dir="auto">{{ tripTitle }}</bdi>
        </h1>
        <p
          v-if="context.readOnly || isExample"
          class="trip-detail__banner-eyebrow"
        >
          {{ isExample ? 'Made-up trip' : 'Shared with you' }}
        </p>
        <p v-if="tripRangeLabel" class="trip-detail__banner-range">
          {{ tripRangeLabel }}
        </p>
        <button
          v-if="!context.readOnly"
          type="button"
          class="trip-detail__banner--tappable"
          :aria-label="`Edit ${tripTitle}`"
          @click="openEditModal"
        />
      </header>
      <TripMapSave
        v-if="context.fullTrip"
        :key="context.trip.id"
        ref="offline"
        :trip="context.fullTrip"
        :paper="paper"
        :space="mapSurfaceRef?.saveSpace ?? null"
      />
      <!-- The search looks on the map, so it waits with the map. It keeps its
           space, because a lower title would change the size of the map. -->
      <div
        ref="toolsEl"
        class="trip-detail__tools"
        :class="{ 'trip-detail__tools--away': isMapAway }"
      />
      <UnscheduledChip
        v-if="unscheduledPins.length > 0 && !isMapCardOpen"
        :count="unscheduledPins.length"
        @click="handleOpenUnscheduled"
      />
    </div>
    <div ref="messagesEl" class="trip-detail__map-messages" />
    <NoMapNote
      v-if="cannotDrawMaps && context.trip && activeTab === 'plan'"
      class="trip-detail__no-map"
    />

    <PaperMessage
      v-if="pinDropError"
      kind="alert"
      class="trip-detail__message trip-detail__pin-drop-error"
    >
      {{ pinDropError }}
    </PaperMessage>
    <PaperMessage
      v-if="addDayError"
      kind="alert"
      class="trip-detail__message trip-detail__add-day-error"
    >
      {{ addDayError }}
    </PaperMessage>
    <PaperMessage
      v-if="scaffoldError"
      kind="alert"
      class="trip-detail__message trip-detail__follow-up-error"
    >
      {{ scaffoldError }}
    </PaperMessage>
    <PaperMessage
      v-if="assignPinError"
      kind="alert"
      class="trip-detail__message trip-detail__follow-up-error"
    >
      {{ assignPinError }}
    </PaperMessage>

    <div
      ref="stageEl"
      class="trip-detail__stage paper-stage"
      :data-closes-on-back="closesOnBack || undefined"
    >
      <!-- Full-viewport map -->
      <Teleport
        v-if="
          context.isLoaded &&
          context.trip &&
          (!context.fullTrip || offline?.map !== undefined)
        "
        :to="mapSpace?.map"
        :disabled="!mapSpace"
      >
        <TripMapSurface
          v-if="!cannotDrawMaps"
          ref="mapSurfaceRef"
          class="trip-detail__map"
          :trip-id="context.trip.id"
          :saved-map="offline?.map"
          :save-label="offline?.label"
          :destinations="context.destinations"
          :class="{
            'trip-detail__map--strip': mapSpace,
            'paper-stage__card': isMapCardOpen,
            'trip-detail__map--away':
              isMapAway || (!isMapCardOpen && !stripSpace && isMapCovered),
          }"
          :sheet-height-px="isStrip ? 0 : sheetHeightPx + marginPx"
          :sheet-height-chosen="isHeightChosen || dragCurrentPx !== null"
          :shown-day-id="mapDayId"
          :read-day-id="mapReading.dayId"
          :near-stop-ids="mapReading.stopIds"
          :is-strip="isStrip || isMapHeld"
          :is-held="isMapHeld"
          :is-covered="!stripSpace && isMapCovered"
          :tools-target="toolsEl"
          :messages-target="mapSpace && messagesEl"
          :margin-target="mapSpace?.margin"
          :guided-drop-enabled="guidedDropEnabled"
          :show-first-run-overlay="showFirstRunOverlay"
          :focus-item-id="focusItemId"
          :open-day-id="openDayId"
          :pin-drop-active="pinDrop.active"
          @open-save="offline?.open()"
          @paper="paper = $event"
          @pin-drop-destination="handlePinDropDestination"
          @cancel-pin-drop="pinDrop.deactivate()"
          @card-open-change="handleCardOpenChange"
          @margin-height="marginPx = $event"
        />
      </Teleport>
      <div
        v-else-if="context.loading"
        class="trip-detail__loading"
        aria-live="polite"
      >
        Loading trip…
      </div>
      <TripMissing
        v-else-if="missingBecause"
        class="trip-detail__missing"
        :because="missingBecause"
      />
      <div
        v-if="context.trip && !stripSpace && !isMapAway"
        class="trip-detail__handle"
        :style="{
          bottom: `${sheetHeightPx}px`,
          height: `${isMapCovered ? MARGIN_ROW_PX : marginPx}px`,
          transition: isFitting ? 'none' : undefined,
        }"
        role="slider"
        aria-orientation="vertical"
        tabindex="0"
        :aria-valuemin="0"
        :aria-valuemax="100"
        :aria-valuenow="sheetHeightRatio"
        aria-label="Drag to change the height"
        title="Drag to change the height"
        @pointerdown="onHandlePointerDown"
        @keydown.arrow-up.prevent="
          setSheetBucket(sheetBucket === 'peek' ? 'half' : 'full')
        "
        @keydown.arrow-down.prevent="
          setSheetBucket(sheetBucket === 'full' ? 'half' : 'peek')
        "
      >
        <FieldIcon name="up" />
        <FieldIcon name="down" />
      </div>

      <!-- Bottom sheet with free-drag + bucket restore -->
      <section
        v-if="context.trip"
        ref="sheetEl"
        class="trip-detail__sheet"
        :class="[`trip-detail__sheet--${sheetBucket}`]"
        :style="{
          height: stripSpace || isMapAway ? '100%' : `${sheetHeightPx}px`,
          transition:
            isFitting || isDragging || stripSpace || isMapAway || isTabChanging
              ? 'none'
              : undefined,
        }"
        role="region"
        aria-label="Plan and bookings"
      >
        <nav
          class="trip-detail__tabs paper-choice paper-signs"
          role="tablist"
          aria-label="Parts of the trip"
          @keydown="moveTab"
        >
          <button
            v-for="tab in tabs"
            :id="`sheet-tab-${tab}`"
            :key="tab"
            type="button"
            role="tab"
            :aria-selected="activeTab === tab"
            aria-controls="sheet-panel"
            :tabindex="activeTab === tab ? 0 : -1"
            class="trip-detail__tab"
            @click="setTab(tab)"
          >
            <FieldIcon
              :name="
                { plan: 'journal', bookings: 'booking', budget: 'budget' }[tab]
              "
            />
            {{ tab }}
          </button>
        </nav>

        <div
          id="sheet-panel"
          ref="sheetBodyRef"
          class="trip-detail__body paper-list"
          role="tabpanel"
          :aria-labelledby="`sheet-tab-${activeTab}`"
        >
          <FollowedTripRow
            v-if="
              db && context.trip && context.readOnly && activeTab === 'plan'
            "
            :db="db"
            :trip-id="context.trip.id"
          />
          <SheetPlanTab
            v-if="activeTab === 'plan'"
            :days="context.days"
            :items-by-day-id="context.itemsByDayId"
            :today-id="todayId"
            :open-day-id="openDayId"
            :trip-title="tripTitle"
            :out-of-range-day-count="outOfRangeDayNumbers.length"
            :double-dates="doubleDates"
            :unscheduled-pins="unscheduledPins"
            :assigning-pin-id="assigningPinId"
            :highlighted-day-numbers="scaffoldedDayNumbers"
            :shown-day-id="shownDayId"
            :next-item-id="stopMarks?.nextId"
            :now-item-ids="stopMarks?.nowIds"
            :removable-day-count="removableDayCount"
            :expansion="dayExpansion"
            @create-item="handleCreateItem"
            @select-item="handleSelectItem"
            @add-day="handlePlanAddDay"
            @remove-empty-days="handleRemoveEmptyDays"
            @needs-height="raiseSheet"
            @show-day="shownDayId = $event"
            @read="handleRead"
            @assign-pin="handleAssignUnscheduledPin"
          />
          <SheetBookingsTab
            v-else-if="activeTab === 'bookings'"
            :bookings="bookingRows"
            :currency="displayCurrency"
            :show-costs="context.hasCosts"
            :next="nextBooking"
            @open-booking="openBooking"
          />
          <SheetBudgetTab
            v-else-if="activeTab === 'budget' && context.hasCosts"
            :trip-id="context.trip?.id"
            :spent="budgetSpent"
            :currency="displayCurrency"
            :categories="budgetCategories"
          />
          <LostTripLine
            v-if="
              db &&
              context.fullTrip &&
              !context.readOnly &&
              activeTab === 'plan'
            "
            :trip="context.fullTrip"
          />
          <TryToday
            v-if="activeTab === 'plan'"
            :trip-id="context.trip.id"
            :end-date="context.trip.end_date"
          />
          <component
            :is="TripShareRow"
            v-if="
              TripShareRow &&
              db &&
              context.fullTrip &&
              !context.readOnly &&
              !isExample &&
              activeTab === 'plan'
            "
            :db="db"
            :trip="context.fullTrip"
          />
          <ExampleTripRow
            v-if="db && isExample && activeTab === 'plan'"
            :db="db"
          />
          <RemoveFollowedTrip
            v-if="
              db && context.trip && context.readOnly && activeTab === 'plan'
            "
            :db="db"
            :trip-id="context.trip.id"
            @removed="afterDelete"
          />
        </div>
      </section>
    </div>

    <ItemModal
      v-if="showModal"
      :item="modalItem"
      :mode="modalMode"
      :day-id="modalDayId"
      :days="context.days"
      @close="closeModal"
    />

    <NewTripModal
      :open="showEditModal"
      mode="edit"
      :initial-values="editInitialValues ?? undefined"
      :error-message="editError"
      :has-plan="hasPlan"
      :trip="context.fullTrip ?? undefined"
      @deleted="afterDelete"
      @close="closeEditModal"
      @submit="handleEditSubmit"
    />
  </div>
</template>

<style scoped>
.trip-detail {
  display: flex;
  flex-direction: column;
  height: 100%;
  /* On a short screen, focus can scroll a hidden margin and take the whole plan off the page. */
  overflow: clip;
  background: var(--paper-bg);
  color: var(--paper-ink);
}

/* The title stands in the margin of the sheet, clear of the map. */
.trip-detail__banner {
  position: relative;
  z-index: 5;
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--paper-unit) var(--paper-margin);
  padding: var(--paper-gap) var(--paper-margin);
}

.trip-detail__banner > header {
  /* A long name takes its two lines beside the search, not a row of its own. */
  position: relative;
  flex: 1 1 0;
  min-width: calc(3 * var(--paper-hit));
}

.trip-detail__banner--tappable {
  position: absolute;
  inset: 0;
  width: 100%;
  min-height: var(--paper-hit);
  cursor: pointer;
}

/* The marks of Thai and Arabic need room above the letters. */
.trip-detail__banner-title {
  padding-block-start: var(--paper-unit);
  color: inherit;
  font: var(--paper-title);
  font-family: var(--paper-hand);
  font-weight: 400;
  text-wrap: balance;
}

/* "Edit trip" shows the whole name, and a screen reader still says it here. */
.trip-detail__banner-title > bdi {
  display: -webkit-box;
  overflow: hidden;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

/* The second line would take the room of the first day. */
.trip-detail--low .trip-detail__banner-title > bdi {
  -webkit-line-clamp: 1;
  line-clamp: 1;
}

/* The name, dates and tabs can fill a short phone. Keep room for the list. */
.trip-detail--low {
  overflow-y: auto;
}

.trip-detail--low .trip-detail__stage {
  min-height: var(--paper-list-room);
  /* A hidden map margin can reach below the list. Stop the page at its edge. */
  overflow: clip;
}

.trip-detail__banner-eyebrow,
.trip-detail__banner-range {
  color: var(--paper-quiet);
  font: var(--paper-small);
}

.trip-detail__banner-eyebrow {
  color: var(--paper-ink);
  font-weight: 700;
}

.trip-detail__message {
  flex: none;
  padding: var(--paper-gap) var(--paper-margin);
  border-block-start: var(--paper-line);
}

.trip-detail__no-map {
  flex: none;
  margin: 0 var(--paper-margin) var(--paper-gap);
}

.trip-detail__stage {
  position: relative;
  flex: 1;
  min-height: 0;
}

.trip-detail__map {
  position: absolute;
  inset-block: 0;
  inset-inline: var(--paper-margin);
  z-index: var(--paper-card-layer, 0);
}

.trip-detail__map--strip {
  inset: 0;
}

/* The map keeps its size and its view, and the keyboard passes it. */
.trip-detail__map--away,
.trip-detail__tools--away {
  visibility: hidden;
}

.trip-detail__map-messages {
  flex: none;
  padding-inline: var(--paper-margin);
}

.trip-detail__loading,
.trip-detail__missing {
  position: absolute;
  inset: 0;
}

.trip-detail__loading {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--paper-quiet);
}

.trip-detail__sheet {
  position: absolute;
  inset-inline: 0;
  inset-block-end: 0;
  z-index: 3;
  display: flex;
  flex-direction: column;
  min-height: var(--space-16);
  background: var(--paper-bg);
  transition: height var(--motion-panel) var(--ease-standard);
  touch-action: none;
}

@media (prefers-reduced-motion: reduce) {
  .trip-detail__sheet {
    transition: none;
  }
}

.trip-detail__handle {
  position: absolute;
  inset-inline-start: var(--paper-margin);
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: start;
  /* The signs stay beside the scale when the margin has more lines. */
  padding-block-start: var(--paper-gap);
  width: var(--paper-hit);
  transition: bottom var(--motion-panel) var(--ease-standard);
  cursor: grab;
  touch-action: none;
}

.trip-detail__handle:active {
  cursor: grabbing;
}

.trip-detail__handle > svg {
  width: var(--space-5);
  height: var(--space-5);
}

.trip-detail__handle > svg + svg {
  margin-block-start: calc(-1 * var(--paper-gap));
}

/* With larger text the tabs take a second line, so no word is cut. */
.trip-detail__tabs {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  margin-inline: var(--paper-margin);
  border-block-end: var(--paper-line);
}

/* All tabs have one width while each word fits. */
.trip-detail__tab {
  flex: 1 0 0;
  min-width: max-content;
  text-transform: capitalize;
}

.trip-detail__tab > svg {
  width: var(--space-5);
  height: var(--space-5);
}

.trip-detail__body {
  flex: 1 1 auto;
  overflow: hidden auto;
  touch-action: pan-y;
  scroll-behavior: smooth;
  /* A stop with the focus stays clear of the heading of its day. */
  scroll-padding-block-start: calc(2 * var(--paper-hit));
}

.trip-detail__body:has(.paper-list__tools) {
  scroll-padding-block-start: 0;
  /* All the controls of the list can pass under the choice of the view. */
  scroll-padding-block-end: calc(var(--paper-hit) + 3 * var(--paper-gap));
}
</style>
