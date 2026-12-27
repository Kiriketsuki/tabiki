<script setup lang="ts">
import { plainReason } from '@/domains/trip-data/services/plain-error'
import { storageAdvice } from '@/shared/db/storage-full'
import { prefersReducedMotion } from '@/shared/motion'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import {
  computed,
  defineAsyncComponent,
  inject,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  watch,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { readShareConfig } from '@/domains/sharing/share-config'
import { useFollowedChanges } from '@/domains/sharing/followed-changes'
import TryToday from '@/domains/today/components/TryToday.vue'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { provideTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { DayRepository } from '@/domains/trip/repositories/DayRepository'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import {
  usePreferencesStore,
  type SheetDetent,
} from '@/shared/stores/preferences-store'
import { clock, phoneTimeZone } from '@/shared/clock'
import { logger } from '@/shared/logger'
import { findToday } from '@/domains/today/time-zones'
import {
  changeTrip,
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
import type { MapCorner } from '@/domains/map/stores/use-map-core'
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
const FollowedTripRow = defineAsyncComponent(
  () => import('@/domains/sharing/components/FollowedTripRow.vue'),
)

type SheetTab = 'plan' | 'bookings' | 'budget'
type AddDayResult = 'added' | 'missing-dates' | 'error'

const route = useRoute()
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

const setTab = (tab: SheetTab) => {
  activeTab.value = tab
  void router.replace({
    path: route.path,
    query: { ...route.query, sheet: tab },
  })
}

function openBooking(bookingId: string): void {
  void router.push({
    name: 'booking-detail',
    params: { slug, bookingId },
  })
}

const rootEl = ref<HTMLElement | null>(null)

// The sheet lives above the tab bar, so the window is taller than its space.
const viewportHeight = () => rootEl.value?.clientHeight || window.innerHeight

const sheetBucket = ref<SheetDetent>(preferences.getSheetDetent(slug))
const sheetRestingPx = ref<number>(
  sheetHeightForBucket(sheetBucket.value, viewportHeight()),
)

const persistSheetBucket = (next: SheetDetent) => {
  sheetBucket.value = next
  preferences.setSheetDetent(slug, next)
}

let measuredViewHeight = 0
let rootResizeObserver: ResizeObserver | null = null

// Keeps the share of the screen that the user chose when the phone rotates.
const refitSheet = () => {
  const nextHeight = viewportHeight()
  if (nextHeight === measuredViewHeight) return
  if (sheetBucket.value !== 'peek') {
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
}

onMounted(() => {
  measuredViewHeight = viewportHeight()
  sheetRestingPx.value = sheetHeightForBucket(
    sheetBucket.value,
    measuredViewHeight,
  )
  if (!rootEl.value || typeof ResizeObserver === 'undefined') return
  rootResizeObserver = new ResizeObserver(refitSheet)
  rootResizeObserver.observe(rootEl.value)
})

onUnmounted(() => rootResizeObserver?.disconnect())

// ------- map cards -------

const bannerRef = ref<HTMLElement | null>(null)
const bannerCorner = ref<MapCorner | null>(null)

// A long trip name wraps, so the banner has no fixed height.
watch(bannerRef, (banner, _previous, onCleanup) => {
  if (!banner) return
  const measure = () => {
    bannerCorner.value = {
      rightPx: banner.offsetLeft + banner.offsetWidth,
      bottomPx: banner.offsetTop + banner.offsetHeight,
    }
  }
  measure()
  if (typeof ResizeObserver === 'undefined') return
  const observer = new ResizeObserver(measure)
  observer.observe(banner)
  onCleanup(() => observer.disconnect())
})

const offline = ref<InstanceType<typeof TripMapSave> | null>(null)
const paper = ref(false)
const mapSurfaceRef = ref<{ closeCards?: () => void } | null>(null)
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
  sheetBeforeCard = null
  if (sheetBucket.value !== 'peek') mapSurfaceRef.value?.closeCards?.()
}

const setSheetBucket = (next: SheetDetent) => {
  persistSheetBucket(next)
  keepChosenSheetHeight()
  sheetRestingPx.value = sheetHeightForBucket(next, viewportHeight())
}

const todayId = computed<string | null>(() => {
  const { days, items, destinations } = context
  const trip = { days, items, destinations }
  return findToday(trip, clock.now(), phoneTimeZone())?.id ?? null
})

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

// The day filter sits between the sheet and the chip for unscheduled places.
const DAY_FILTER_SPACE_PX = 72
const dayFilterSpacePx = computed(() =>
  context.days.length > 0 ? DAY_FILTER_SPACE_PX : 0,
)

// ------- sheet drag -------

const sheetEl = ref<HTMLElement | null>(null)
const dragStartY = ref<number | null>(null)
const dragStartHeight = ref(0)
const dragCurrentPx = ref<number | null>(null)

const sheetHeightPx = computed(
  () => dragCurrentPx.value ?? sheetRestingPx.value,
)
const sheetHeightRatio = computed(() =>
  Math.round((sheetHeightPx.value / Math.max(1, viewportHeight())) * 100),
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
    Math.min(viewportHeight(), dragStartHeight.value - dy),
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

// ------- derived data -------

const tripTitle = computed(() => context.trip?.name ?? slug)

const tripRangeLabel = computed(() => {
  const start = context.trip?.start_date
  const end = context.trip?.end_date
  if (!start) return ''
  if (!end) return start
  if (end === start) return start
  return `${start} → ${end}`
})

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

const guidedDropEnabled = computed(
  () =>
    isGuidedMode.value &&
    !context.readOnly &&
    context.trip !== null &&
    context.destinations.length === 0,
)

const showFirstRunOverlay = computed(
  () => guidedDropEnabled.value && unscheduledPins.value.length === 0,
)

const displayCurrency = computed(
  () => context.trip?.home_currency ?? preferences.defaultHomeCurrency,
)

const bookingRows = computed<SheetBookingRow[]>(() =>
  context.bookings.map((b) => ({
    id: b.id,
    type: b.type,
    title: b.name,
    meta: b.provider ?? b.confirmation_code ?? undefined,
    amount: b.cost_amount ?? 0,
    currency: b.cost_currency ?? displayCurrency.value,
    status: b.status,
    dateLabel: b.date_start ?? undefined,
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
  setTab('plan')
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

const reportAddDayError = (
  message: string,
  logLabel: string,
  err?: unknown,
): AddDayResult => {
  addDayError.value = storageAdvice(err) ?? message
  logger.error(logLabel, err ?? new Error(message))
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
      '[add-day] database unavailable',
    )
  }
  if (!tripId) {
    return reportAddDayError(
      'Tabiki could not add the day. Reload the page.',
      '[add-day] trip unavailable',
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
    return reportAddDayError(
      'Tabiki could not add the day. Try again.',
      '[add-day] create or refresh failed',
      err,
    )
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
  setTab('plan')
  openEditModal()
}

const handlePlanAddDay = async () => {
  const addDayResult = await handleAddDay()
  if (addDayResult === 'missing-dates') {
    promptForTripDates()
  }
}

// ------- pin-drop mode -------

const handleEscKey = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && pinDrop.active) {
    pinDrop.deactivate()
  }
}

watch(
  () => pinDrop.active,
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
      setTab('plan')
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
  ...payload
}: {
  name: string
  start_date: string
  end_date: string
  move_by?: number
}) => {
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
      const changed = await changeTrip(db, entity, readFrom, moveBy)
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
  <div ref="rootEl" class="trip-detail">
    <!-- Full-viewport map -->
    <TripMapSurface
      v-if="
        context.isLoaded &&
        context.trip &&
        (!context.fullTrip || offline?.map !== undefined)
      "
      ref="mapSurfaceRef"
      class="trip-detail__map"
      :trip-id="context.trip.id"
      :saved-map="offline?.map"
      :save-label="offline?.label"
      :destinations="context.destinations"
      :sheet-height-px="sheetHeightPx"
      :covered-corner="bannerCorner"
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
    />
    <div
      v-else-if="context.loading"
      class="trip-detail__loading"
      aria-live="polite"
    >
      Loading trip…
    </div>
    <div v-else-if="goneBecause" class="trip-detail__error" role="alert">
      <template v-if="goneBecause === 'stopped'">
        <h1 class="trip-detail__error-title">The planner stopped this link</h1>
        <p>Ask the person who planned the trip for a new link.</p>
      </template>
      <template v-else>
        <h1 class="trip-detail__error-title">
          This trip is not on this phone any more
        </h1>
        <p>Open the link again to get the trip back.</p>
      </template>
      <RouterLink to="/" class="trip-detail__error-link">
        See all trips
      </RouterLink>
    </div>
    <div v-else-if="context.error" class="trip-detail__error" role="alert">
      <h1 class="trip-detail__error-title">This trip did not open</h1>
      <p>
        {{ context.error }}. A link opens only a trip that is saved on this
        device.
      </p>
      <RouterLink to="/" class="trip-detail__error-link">
        See all trips
      </RouterLink>
    </div>
    <div
      v-if="pinDropError"
      class="trip-detail__pin-drop-error"
      role="alert"
      aria-live="polite"
    >
      {{ pinDropError }}
    </div>
    <div
      v-if="addDayError"
      class="trip-detail__add-day-error"
      role="alert"
      aria-live="polite"
    >
      {{ addDayError }}
    </div>
    <div
      v-if="scaffoldError"
      class="trip-detail__follow-up-error"
      role="alert"
      aria-live="polite"
    >
      {{ scaffoldError }}
    </div>
    <div
      v-if="assignPinError"
      class="trip-detail__follow-up-error"
      role="alert"
      aria-live="polite"
    >
      {{ assignPinError }}
    </div>

    <!-- Parchment banner (top-left overlay) -->
    <div v-if="context.trip" ref="bannerRef" class="trip-detail__banner">
      <header
        :class="{ 'trip-detail__banner--tappable': !context.readOnly }"
        :aria-label="context.readOnly ? undefined : `Edit ${tripTitle}`"
        :tabindex="context.readOnly ? undefined : 0"
        :role="context.readOnly ? undefined : 'button'"
        @click="openEditModal"
        @keydown.enter="openEditModal"
        @keydown.space.prevent="openEditModal"
      >
        <p class="trip-detail__banner-eyebrow">
          {{ context.readOnly ? 'Shared with you' : 'Your trip' }}
        </p>
        <h1 class="trip-detail__banner-title">{{ tripTitle }}</h1>
        <p v-if="tripRangeLabel" class="trip-detail__banner-range mono">
          {{ tripRangeLabel }}
        </p>
      </header>
      <TripMapSave
        v-if="context.fullTrip"
        :key="context.trip.id"
        ref="offline"
        :trip="context.fullTrip"
        :paper="paper"
      />
    </div>

    <div
      v-if="unscheduledPins.length > 0 && !isMapCardOpen"
      class="trip-detail__unscheduled-chip"
      :style="{ bottom: `${sheetHeightPx + 16 + dayFilterSpacePx}px` }"
    >
      <UnscheduledChip
        :count="unscheduledPins.length"
        @click="handleOpenUnscheduled"
      />
    </div>

    <!-- Bottom sheet with free-drag + bucket restore -->
    <section
      v-if="context.trip"
      ref="sheetEl"
      class="trip-detail__sheet"
      :class="[`trip-detail__sheet--${sheetBucket}`]"
      :style="{
        height: `${sheetHeightPx}px`,
        transition: isDragging ? 'none' : undefined,
      }"
      role="region"
      aria-label="Plan and bookings"
    >
      <div
        class="trip-detail__handle"
        role="slider"
        aria-orientation="vertical"
        tabindex="0"
        :aria-valuemin="0"
        :aria-valuemax="100"
        :aria-valuenow="sheetHeightRatio"
        aria-label="Drag to change the height"
        @pointerdown="onHandlePointerDown"
        @keydown.arrow-up.prevent="
          setSheetBucket(sheetBucket === 'peek' ? 'half' : 'full')
        "
        @keydown.arrow-down.prevent="
          setSheetBucket(sheetBucket === 'full' ? 'half' : 'peek')
        "
      >
        <span class="trip-detail__grip" aria-hidden="true" />
      </div>

      <nav
        class="trip-detail__tabs"
        role="tablist"
        aria-label="Parts of the trip"
      >
        <button
          v-for="tab in tabs"
          :id="`sheet-tab-${tab}`"
          :key="tab"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab"
          :aria-controls="`sheet-panel-${tab}`"
          :tabindex="activeTab === tab ? 0 : -1"
          class="trip-detail__tab"
          :class="{ 'trip-detail__tab--active': activeTab === tab }"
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
        :id="`sheet-panel-${activeTab}`"
        ref="sheetBodyRef"
        class="trip-detail__body"
        role="tabpanel"
        :aria-labelledby="`sheet-tab-${activeTab}`"
      >
        <component
          :is="TripShareRow"
          v-if="
            TripShareRow &&
            db &&
            context.fullTrip &&
            !context.readOnly &&
            activeTab === 'plan'
          "
          :db="db"
          :trip="context.fullTrip"
        />
        <FollowedTripRow
          v-if="db && context.trip && context.readOnly && activeTab === 'plan'"
          :db="db"
          :trip-id="context.trip.id"
        />
        <TryToday
          v-if="activeTab === 'plan'"
          :trip-id="context.trip.id"
          :end-date="context.trip.end_date"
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
          :removable-day-count="removableDayCount"
          @create-item="handleCreateItem"
          @select-item="handleSelectItem"
          @add-day="handlePlanAddDay"
          @remove-empty-days="handleRemoveEmptyDays"
          @assign-pin="handleAssignUnscheduledPin"
        />
        <SheetBookingsTab
          v-else-if="activeTab === 'bookings'"
          :bookings="bookingRows"
          :currency="displayCurrency"
          :show-costs="context.hasCosts"
          @open-booking="openBooking"
        />
        <SheetBudgetTab
          v-else-if="activeTab === 'budget' && context.hasCosts"
          :trip-id="context.trip?.id"
          :spent="budgetSpent"
          :currency="displayCurrency"
          :categories="budgetCategories"
        />
        <RemoveFollowedTrip
          v-if="db && context.trip && context.readOnly && activeTab === 'plan'"
          :db="db"
          :trip-id="context.trip.id"
          @removed="afterDelete"
        />
      </div>
    </section>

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
  position: relative;
  height: 100%;
  width: 100%;
  overflow: hidden;
  color: var(--color-ink);
}

.trip-detail__map {
  position: absolute;
  inset: 0;
  z-index: 0;
}

.trip-detail__loading,
.trip-detail__error {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-ink-dim);
  font-family: var(--font-body);
}

.trip-detail__error {
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-6);
  text-align: center;
}

.trip-detail__error-title {
  font-size: var(--text-xl);
}

.trip-detail__error-link {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap-target);
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--color-accent-primary);
  border-radius: var(--radius-stamp);
  background: var(--color-surface);
  color: var(--color-accent-primary);
  font-weight: 600;
  text-decoration: none;
}

.trip-detail__pin-drop-error,
.trip-detail__add-day-error {
  position: absolute;
  top: 88px;
  left: 12px;
  right: 12px;
  z-index: 4;
  padding: 12px 14px;
  border: 1px solid var(--color-accent-danger);
  border-radius: var(--radius-card);
  background: var(--color-surface);
  box-shadow: var(--shadow-md);
  color: var(--color-accent-danger);
  font-family: var(--font-body);
}

.trip-detail__follow-up-error {
  position: absolute;
  top: 144px;
  left: 12px;
  right: 12px;
  z-index: 4;
  padding: 12px 14px;
  border: 1px solid var(--color-accent-danger);
  border-radius: var(--radius-card);
  background: var(--color-surface);
  box-shadow: var(--shadow-md);
  color: var(--color-accent-danger);
  font-family: var(--font-body);
}

.trip-detail__banner {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 2;
  max-width: 60%;
  background: var(--color-surface);
  border: 1px solid var(--color-rule);
  border-radius: var(--radius-paper);
  padding: 10px 14px 12px;
  box-shadow: var(--shadow-sm);
  font-family: var(--font-body);
  transition:
    box-shadow var(--motion-feedback) var(--ease-standard),
    border-color var(--motion-feedback) var(--ease-standard);
}

/* The open map tools need the full width of a phone. */
@media (max-width: 640px) {
  .trip-detail:has(.map-tools-panel) .trip-detail__banner {
    visibility: hidden;
  }
}

.trip-detail__banner--tappable {
  cursor: pointer;
}

.trip-detail__banner:has(.trip-detail__banner--tappable:hover) {
  border-color: var(--color-accent-primary);
  box-shadow: var(--shadow-md);
}

.trip-detail__banner--tappable:focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 2px;
}

.trip-detail__banner-eyebrow {
  margin: 0;
  font-size: var(--text-xs);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-ink-dim);
}

.trip-detail__banner-title {
  margin: 2px 0 0;
  font-family: var(--font-display);
  font-size: var(--text-xl);
  color: var(--color-ink);
}

.trip-detail__banner-range {
  margin: 4px 0 0;
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-pencil);
}

.trip-detail__unscheduled-chip {
  position: absolute;
  right: 12px;
  z-index: 3;
}

.trip-detail__sheet {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 3;
  background: var(--color-surface);
  border-top: 1px solid var(--color-rule);
  border-top-left-radius: var(--radius-modal);
  border-top-right-radius: var(--radius-modal);
  box-shadow: var(--shadow-md);
  display: flex;
  flex-direction: column;
  min-height: 64px;
  transition: height var(--motion-panel) var(--ease-standard);
  touch-action: none;
}

@media (prefers-reduced-motion: reduce) {
  .trip-detail__sheet {
    transition: none;
  }
}

.trip-detail__handle {
  height: 44px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: grab;
  touch-action: none;
}

.trip-detail__handle:active {
  cursor: grabbing;
}

.trip-detail__handle:focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 2px;
}

.trip-detail__grip {
  display: block;
  width: 40px;
  height: 4px;
  border-radius: var(--radius-pill);
  background: var(--color-rule);
}

.trip-detail__tabs {
  display: flex;
  border-bottom: 1px dashed var(--color-rule);
  padding: 0 12px;
  gap: 4px;
  flex-shrink: 0;
}

.trip-detail__tab {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  padding: 8px 14px;
  border: 0;
  background: transparent;
  color: var(--color-ink-dim);
  cursor: pointer;
  text-transform: capitalize;
  border-radius: var(--radius-stamp) var(--radius-stamp) 0 0;
  min-height: 44px;
}

.trip-detail__tab:hover {
  color: var(--color-ink);
}

.trip-detail__tab:focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 2px;
}

.trip-detail__tab--active {
  color: var(--color-accent-primary);
  box-shadow: inset 0 2px 0 var(--color-accent-primary);
}

.trip-detail__body {
  flex: 1 1 auto;
  overflow-y: auto;
  overflow-x: hidden;
  touch-action: pan-y;
  scroll-behavior: smooth;
}
</style>
