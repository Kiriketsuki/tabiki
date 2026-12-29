<script setup lang="ts">
import FollowedTripSpace from '@/domains/sharing/components/FollowedTripSpace.vue'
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
import { useRoute } from 'vue-router'
import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import {
  restoreMap,
  savedMapOf,
  type SavedMap,
} from '@/domains/map/services/saved-map'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { savedWalks } from '@/domains/route/services/saved-walks'
import TripMissing from '@/domains/trip/components/TripMissing.vue'
import type { MissingReason } from '@/domains/trip/missing-trip'
import { readShareConfig } from '@/domains/sharing/share-config'
import { clockOffset, phoneTimeZone } from '@/shared/clock'
import { isPoint } from '@/shared/point'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperSheet } from '@/shared/ui/paper'
import { addContextOf } from '../add-stop-plan'
import AddStopSheet from '../components/AddStopSheet.vue'
import ChangeBar from '../components/ChangeBar.vue'
import DetailsSheet from '../components/DetailsSheet.vue'
import MoveSheet from '../components/MoveSheet.vue'
import NextStop from '../components/NextStop.vue'
import SaveMapOffer from '../components/SaveMapOffer.vue'
import SmallMap from '../components/SmallMap.vue'
import type { StopAction } from '../components/StopActions.vue'
import StopList from '../components/StopList.vue'
import StopSheet from '../components/StopSheet.vue'
import TodaySheet from '../components/TodaySheet.vue'
import { useNow } from '../composables/use-now'
import { useQuickChanges } from '../composables/use-quick-changes'
import { useAddStopStore } from '../stores/add-stop-store'
import { useSavedTrip } from '../composables/use-saved-trip'
import { loadWalks } from '../load-walks'
import { firstDate, lastDate } from '../timeline'
import { describeToday } from '../today-screen'
import type { TicketRequest } from '../open-ticket'
import {
  canMove,
  fixChange,
  skipChange,
  unskipChange,
} from '../quick-change-plan'
import type { PreparedChange } from '../quick-change-plan'
import type { StopCard } from '../today-screen'
import '../components/today.css'
import { isFollowedTripId } from '@/domains/sharing/models/followed-trip'
import { provideTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import {
  cleanName,
  NAME_FIELD,
  providePlannerName,
} from '@/domains/sharing/planner-name'

const TicketDialog = defineAsyncComponent(
  () => import('../components/TicketDialog.vue'),
)
// The code of the sharing loads after the page, and only in a build with a server.
const SendChangeLine = readShareConfig()
  ? defineAsyncComponent(
      () => import('@/domains/sharing/components/SendChangeLine.vue'),
    )
  : null
const FollowedTripRow = defineAsyncComponent({
  loader: () => import('@/domains/sharing/components/FollowedTripRow.vue'),
  loadingComponent: FollowedTripSpace,
  delay: 0,
})
const PlanChanges = defineAsyncComponent(
  () => import('../components/PlanChanges.vue'),
)
const db = inject(DB_KEY, null)
/** No line fits above "Open in Maps" here, so the changes stand below it. */
const SHORT_PHONE_HEIGHT = 600
const isShortPhone = window.innerHeight <= SHORT_PHONE_HEIGHT
const sendLine = ref<{ send(): Promise<string | undefined> }>()
const canSend = ref(false)

const { params } = useRoute()
const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug

// A trip from a link has no edit controls.
const isReadOnly = isFollowedTripId(slug)
provideTripReadOnly(ref(isReadOnly))

const { saved, reload } = useSavedTrip(slug)
/** The same words as on the plan page of a shared trip. */
const missingBecause = computed<MissingReason>(() => {
  const { status } = saved.value
  if (status === 'stopped' || status === 'removed' || status === 'missing')
    return status
  return 'unreadable'
})
const now = useNow()
const trip = computed(() =>
  saved.value.status === 'ready' ? saved.value.trip : undefined,
)
// The page reads the ways only with the trip. A line that arrives later would
// move the buttons below it under a finger.
const walks = computed(() => (trip.value ? savedWalks(slug) : []))
providePlannerName(
  computed(() => (isReadOnly ? cleanName(trip.value?.trip[NAME_FIELD]) : '')),
)
const phoneZone = computed(() => (now.value ? phoneTimeZone() : ''))
const screen = computed(
  () =>
    trip.value &&
    describeToday(trip.value, now.value, phoneZone.value, walks.value),
)

// The phone can remove the tiles and leave the list. Only null means that
// we know there is no map. While we check, show the pins without fetching.
const savedMap = shallowRef<SavedMap | null>()
let mapCheck = 0
function readSavedMap() {
  const run = ++mapCheck
  // A map can lose this list when the phone ends the app. So the check looks for a map in
  // any case, and a page that knows of none keeps its picture until the answer.
  if (savedMapOf(slug)) savedMap.value = undefined
  void restoreMap(slug).then((map) => {
    if (run === mapCheck) savedMap.value = map
  })
}
function checkMapOnReturn() {
  if (document.visibilityState === 'visible') readSavedMap()
}
onMounted(() => {
  readSavedMap()
  window.addEventListener('tabiki:map-removed', readSavedMap)
  document.addEventListener('visibilitychange', checkMapOnReturn)
})
onUnmounted(() => {
  mapCheck++
  window.removeEventListener('tabiki:map-removed', readSavedMap)
  document.removeEventListener('visibilitychange', checkMapOnReturn)
})

/** From the day before the trip until its last day, a saved map can still help. */
const needsMap = computed(() => {
  if (!trip.value || !screen.value) return false
  const { date } = screen.value
  return (
    addDaysISO(firstDate(trip.value), -1) <= date &&
    date <= lastDate(trip.value) &&
    trip.value.items.some((item) => isPoint(item.location))
  )
})

// The ways load for the next visit. A test day sends nothing.
let loading: AbortController | undefined
watch(
  trip,
  (current) => {
    loading?.abort()
    const today = screen.value?.date
    if (!current || !today || !needsMap.value || clockOffset.value !== 0) return
    loading = new AbortController()
    void loadWalks(
      slug,
      current,
      phoneZone.value,
      [today, addDaysISO(today, 1)],
      loading.signal,
    )
  },
  { immediate: true },
)
onUnmounted(() => loading?.abort())

/** The day before a trip is the time to keep it on the phone. */
const isBefore = computed(
  () =>
    trip.value !== undefined &&
    screen.value !== undefined &&
    screen.value.date < firstDate(trip.value),
)

const tripName = computed(() => trip.value?.trip.name ?? '')
/** Outside the days of the trip, the line of the day names the trip already. */
const dayNamesTrip = computed(
  () => screen.value?.day.startsWith(tripName.value) === true,
)

/** One sheet is open at a time. */
type Sheet =
  | { readonly kind: 'notes' }
  | {
      readonly kind: 'stop' | 'later' | 'longer' | 'details'
      readonly stop: StopCard
    }
const sheet = ref<Sheet>()

const changes = useQuickChanges({
  tripId: slug,
  date: () => screen.value?.date,
  reload,
})
const { bar, busy, error, lastChange } = changes

// The plus button belongs to the tab bar, so a store connects both.
const addStop = useAddStopStore()
const addContext = computed(() =>
  trip.value && !isReadOnly
    ? addContextOf(trip.value, now.value, phoneZone.value)
    : undefined,
)
watch(addContext, (context) => (addStop.isPossible = context !== undefined), {
  immediate: true,
})
onUnmounted(() => addStop.close())

function open(next: Sheet | undefined): void {
  changes.clearError()
  addStop.isOpen = false
  sheet.value = next
}

/**
 * The page keeps the ticket, and not the block of the stop. That block goes to the
 * next stop by itself, and a person can stand at a door in that moment.
 */
const shownTicket = shallowRef<TicketRequest>()
function openTicket(request: TicketRequest): void {
  shownTicket.value = request
}
async function closeTicket(): Promise<void> {
  const opener = shownTicket.value?.opener
  shownTicket.value = undefined
  // The page behind the ticket takes no focus until the ticket is gone.
  await nextTick()
  if (sheet.value) return
  const target = opener?.isConnected
    ? opener
    : document.querySelector<HTMLElement>('.today-next a, .today-next button')
  target?.focus({ preventScroll: true })
}

/** Another window can change the stop of the open sheet. This runs before Vue
    draws the sheet again, so the sheet never sees a stop that is gone. */
watch(trip, (current) => {
  const shown = sheet.value
  if (!current || !shown || shown.kind === 'notes' || !shown.stop.hasItem)
    return
  const { id } = shown.stop
  if (!current.items.some((item) => item.id === id)) {
    open(undefined)
    changes.tell('This stop is no longer in the plan.')
  } else if (
    (shown.kind === 'later' || shown.kind === 'longer') &&
    !canMove(current, id)
  ) {
    open(undefined)
    changes.tell('This stop changed in another window.')
  }
})

/** A failure keeps the sheet open, so that its text explains the reason. A sheet
    that opens during the save stays open too. */
/**
 * The next stop can have the same flight. Then the page shows its terminal once,
 * and a short phone also shows its code once.
 */
function currentFacts({ flight, booking }: StopCard): readonly string[] {
  const next = screen.value?.next
  const isCodeBelow = isShortPhone && booking?.code === next?.booking?.code
  return [
    flight !== next?.flight && flight,
    !isCodeBelow && booking?.code,
  ].filter((text): text is string => Boolean(text))
}

async function save(prepared: PreparedChange, stop?: StopCard): Promise<void> {
  const shown = sheet.value
  const isSaved = await changes.save(prepared)
  const isGone = trip.value?.items.every((item) => item.id !== stop?.id)
  if (isSaved && sheet.value === shown) open(undefined)
  else if (stop && isGone) changes.tell('This stop is no longer in the plan.')
  else if (!sheet.value && stop) sheet.value = { kind: 'stop', stop }
}

function act(action: StopAction, stop: StopCard): void {
  if (!trip.value) return
  if (action === 'skip') void save(skipChange(trip.value, stop.id), stop)
  else if (action === 'unskip') {
    void save(unskipChange(trip.value, stop.id), stop)
  } else open({ kind: action, stop })
}

/** The bar goes away by itself, so its answer starts the time again. */
async function sendToGroup(): Promise<void> {
  const answer = await sendLine.value?.send()
  if (answer) changes.tell(answer)
}

function setFixed(stop: StopCard, isFixed: boolean): void {
  if (trip.value) void save(fixChange(trip.value, stop.id, isFixed), stop)
}
</script>

<template>
  <div v-if="screen" class="today">
    <header class="today__top">
      <div>
        <p v-if="!dayNamesTrip" class="today__trip tabiki-hand">
          <bdi dir="auto">{{ tripName }}</bdi>
        </p>
        <h1 class="today__day">
          <template v-if="dayNamesTrip">
            <bdi class="today__trip tabiki-hand">{{ tripName }}</bdi
            >{{ screen.day.slice(tripName.length) }}
          </template>
          <template v-else>{{ screen.day }}</template>
        </h1>
      </div>
      <RouterLink
        class="today__plan"
        :to="{
          name: 'trip-detail',
          params: { slug },
          query: { day: 'today' },
        }"
      >
        Plan
        <FieldIcon name="next" />
      </RouterLink>
    </header>

    <PaperSheet class="today__body" split>
      <div class="today__now" :class="{ 'today__now--short': isShortPhone }">
        <PlanChanges
          v-if="isReadOnly && db && trip && !isShortPhone"
          :db="db"
          :trip-id="slug"
          :trip="trip"
          :date="screen.date"
          :now="now"
          :phone-zone="phoneZone"
        />
        <button
          v-for="{ label, stop } in screen.current"
          :key="stop.id"
          type="button"
          class="today-current"
          aria-haspopup="dialog"
          @click="open({ kind: 'stop', stop })"
        >
          <span>
            <span class="today-current__label">{{ label }}</span>
            <bdi class="today-current__name">{{ stop.name }}</bdi>
            <span
              v-for="text in currentFacts(stop)"
              :key="text"
              class="today-current__code"
            >
              {{ text }}
            </span>
          </span>
          <FieldIcon name="next" />
        </button>

        <p v-if="screen.headline" class="today__headline">
          {{ screen.headline }}
        </p>
        <FollowedTripRow
          v-if="isReadOnly && db && isBefore"
          class="today-shared"
          :db="db"
          :trip-id="slug"
        />
        <NextStop
          v-if="screen.next"
          :key="screen.next.id"
          :label="screen.label"
          :stop="screen.next"
          :leave="screen.leave"
          :slug="slug"
          :notes-title="screen.notes?.title"
          :busy="busy"
          :offers-to-add="screen.isEmpty && addStop.isPossible"
          @add="addStop.isOpen = true"
          @open-notes="open({ kind: 'notes' })"
          @act="act($event, screen.next)"
          @open-ticket="openTicket"
        />
        <PlanChanges
          v-if="isReadOnly && db && trip && isShortPhone"
          :db="db"
          :trip-id="slug"
          :trip="trip"
          :date="screen.date"
          :now="now"
          :phone-zone="phoneZone"
        />
        <button
          v-if="!screen.next && screen.isEmpty && addStop.isPossible"
          type="button"
          class="today-button"
          aria-haspopup="dialog"
          @click="addStop.isOpen = true"
        >
          Add a stop today
        </button>
        <RouterLink
          v-if="!screen.next"
          class="today-link"
          :to="{ name: 'trip-detail', params: { slug } }"
        >
          See the whole trip
        </RouterLink>
      </div>
      <div class="today__rest">
        <SmallMap
          v-if="screen.next"
          :next="screen.next"
          :current="screen.current[0]?.stop"
          :slug="slug"
          :saved-map="savedMap"
          :has-walk="screen.leave !== undefined"
        >
          <SaveMapOffer
            v-if="trip && needsMap"
            :trip="trip"
            :saved-map="savedMap"
            @saved="readSavedMap"
          />
        </SmallMap>
        <StopList
          v-for="list in screen.lists"
          :key="list.title"
          :list="list"
          @open="open({ kind: 'stop', stop: $event })"
        />
        <p v-if="lastChange && !bar" class="today-last">
          <span>Last change: {{ lastChange }}.</span>
          <button
            type="button"
            class="today-link"
            :disabled="busy"
            @click="changes.undo()"
          >
            Undo
          </button>
        </p>
        <component
          :is="SendChangeLine"
          v-if="SendChangeLine && trip"
          ref="sendLine"
          v-model:can-send="canSend"
          :trip="trip"
          :aria-live="bar ? 'off' : 'polite'"
        />
        <FollowedTripRow
          v-if="isReadOnly && db && !isBefore"
          class="today-shared"
          :db="db"
          :trip-id="slug"
        />
      </div>
    </PaperSheet>

    <p v-if="screen.zoneNote" class="today__foot">{{ screen.zoneNote }}</p>

    <ChangeBar
      v-if="bar"
      :bar="bar"
      :busy="busy"
      :can-send="canSend"
      @undo="changes.undo()"
      @send="sendToGroup"
    />

    <TicketDialog
      v-if="shownTicket"
      :ticket="shownTicket.ticket"
      @close="closeTicket"
    />
    <StopSheet
      v-if="sheet?.kind === 'stop' && !shownTicket"
      :stop="sheet.stop"
      :slug="slug"
      :busy="busy"
      :error="error"
      @close="open(undefined)"
      @act="act($event, sheet.stop)"
      @open-ticket="openTicket"
      @fix="setFixed(sheet.stop, $event)"
    />
    <MoveSheet
      v-if="trip && (sheet?.kind === 'later' || sheet?.kind === 'longer')"
      :trip="trip"
      :stop="sheet.stop"
      :kind="sheet.kind"
      :phone-zone="phoneZone"
      :busy="busy"
      :error="error"
      @close="open(undefined)"
      @save="save"
    />
    <DetailsSheet
      v-if="trip && sheet?.kind === 'details'"
      :trip="trip"
      :stop="sheet.stop"
      :busy="busy"
      :error="error"
      @close="open(undefined)"
      @save="save"
    />
    <AddStopSheet
      v-if="trip && addContext && addStop.isOpen"
      :trip="trip"
      :context="addContext"
      :busy="busy"
      :error="error"
      @close="open(undefined)"
      @save="save"
    />
    <TodaySheet
      v-if="sheet?.kind === 'notes' && screen.notes"
      :title="screen.notes.title"
      @close="open(undefined)"
    >
      <p class="today-sheet__notes" tabindex="0">{{ screen.notes.text }}</p>
    </TodaySheet>
  </div>

  <div v-else-if="saved.status === 'loading'" class="today" aria-busy="true" />
  <TripMissing v-else :because="missingBecause" class="today" />
</template>
