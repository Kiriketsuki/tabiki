<script setup lang="ts">
import { rememberOpener } from '@/shared/ui/use-focus-return'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import LeaveQuestion from '@/shared/ui/LeaveQuestion.vue'
import { useLeaveQuestion } from '@/shared/use-leave-question'
import {
  Dialog,
  DialogPanel,
  DialogTitle,
  TransitionChild,
  TransitionRoot,
} from '@headlessui/vue'
import {
  computed,
  ref,
  shallowRef,
  watch,
  nextTick,
  defineAsyncComponent,
} from 'vue'
import DeleteTripPanel from './DeleteTripPanel.vue'
import DestinationList from './DestinationList.vue'
import GoalField from './GoalField.vue'
import { isPoint, pointOf, type Point } from '@/shared/point'
import {
  changesOf,
  placeText,
  readPlace,
  toDraft,
  type DestinationChanges,
  type DestinationDraft,
} from '../destination-drafts'
import type { FullTrip } from '../models/persisted'
import { addDaysISO, daysBetweenISO } from '@/domains/itinerary/utils/date-iso'
import { localDate, phoneTimeZone } from '@/shared/clock'
import { COMMON_CURRENCY_OPTIONS } from '@/shared/currency-options'
import DateField from '@/shared/ui/DateField.vue'
import {
  PaperButton,
  PaperField,
  PaperMessage,
  PaperSheet,
} from '@/shared/ui/paper'

interface NewTripSubmit {
  name: string
  start_date: string
  end_date: string
  /** Only when the person chose to move the whole plan with the dates. */
  move_by?: number
  /** Only in the form of a saved trip. */
  destinations?: DestinationChanges
  currency?: string
}

const props = withDefaults(
  defineProps<{
    open: boolean
    mode?: 'create' | 'edit'
    initialValues?: { name?: string; start_date?: string; end_date?: string }
    errorMessage?: string | null
    /** The trip has stops or pins, so a move of its dates needs a question. */
    hasPlan?: boolean
    trip?: FullTrip
  }>(),
  {
    mode: 'create',
    initialValues: () => ({}),
    errorMessage: null,
    hasPlan: false,
    trip: undefined,
  },
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'deleted'): void
  (e: 'submit', payload: NewTripSubmit): void
}>()

function todayISO(): string {
  // A new trip is real data, so a test day does not change its date.
  return localDate(new Date(), phoneTimeZone())
}

function tomorrowISO(): string {
  return addDaysISO(todayISO(), 1)
}

const name = ref('')
const startDate = ref(todayISO())
const endDate = ref(tomorrowISO())
/** A person chose the end. Before that, it is only a guess of the app. */
const isEndChosen = ref(false)
/** The last dates that fitted together, with an end that a person chose. */
const fitting = ref({ start: startDate.value, end: endDate.value })
const submitting = ref(false)
const question = shallowRef<FullTrip>()
const deleting = ref(false)
const panel = ref<InstanceType<typeof DeleteTripPanel>>()
const deleteButton = ref<HTMLButtonElement>()
const container = ref<HTMLElement>()
const body = ref<HTMLElement>()

let giveFocusBack = () => {}

function revealName() {
  const input = body.value?.querySelector('input[autofocus]:focus')
  input?.closest('.paper-field')?.scrollIntoView?.({ block: 'nearest' })
}

// The keyboard can shrink the scroll area after the viewport event.
watch(body, (element, _, onCleanup) => {
  if (!element || typeof ResizeObserver === 'undefined') return
  const observer = new ResizeObserver(revealName)
  observer.observe(element)
  onCleanup(() => observer.disconnect())
})

// The phone keyboard can cover part of the layout viewport. Keep the actions
// inside the visible area, even when the browser pans to the name field.
watch(container, (element, _, onCleanup) => {
  const view = window.visualViewport
  if (!element || !view) return
  const fit = () => {
    element.style.setProperty('--trip-height', view.height + 'px')
    element.style.top = view.offsetTop + 'px'
  }
  fit()
  view.addEventListener('resize', fit)
  view.addEventListener('scroll', fit)
  onCleanup(() => {
    view.removeEventListener('resize', fit)
    view.removeEventListener('scroll', fit)
  })
})

const currency = ref('')
/** A trip from a file can have a currency that is not in the list. */
const currencies = computed(() => [
  ...new Set([
    props.trip?.trip.home_currency ?? '',
    ...COMMON_CURRENCY_OPTIONS,
  ]),
])
const oldDestinations = shallowRef<readonly DestinationDraft[]>([])
const destinations = shallowRef<readonly DestinationDraft[]>([])
/** The destination whose place the person looks for on the map. */
const placing = shallowRef<{ draft: DestinationDraft; opener: HTMLElement }>()
const PlaceOnMap = defineAsyncComponent(
  () => import('@/domains/map/components/PlaceOnMap.vue'),
)
/**
 * The window takes its name from the title that mounts last, and a title that goes
 * clears the name. So the title of the form comes back one update after the map goes.
 */
const formHasTitle = ref(true)
watch(placing, async (now) => {
  if (now) formHasTitle.value = false
  else {
    await nextTick()
    formHasTitle.value = true
  }
})
const placesAround = computed<Point[]>(() =>
  [
    ...destinations.value.map(({ place }) => readPlace(place)),
    ...(props.trip?.items ?? []).map(({ location }) => pointOf(location)),
  ].filter(isPoint),
)

function leaveMap(place?: Point): void {
  const { draft, opener } = placing.value ?? {}
  placing.value = undefined
  if (place && draft) {
    destinations.value = destinations.value.map((one) =>
      one.key === draft.key ? { ...one, place: placeText(place) } : one,
    )
  }
  void nextTick(() => opener?.focus())
}

const destinationList = ref<InstanceType<typeof DestinationList>>()
const goalField = ref<InstanceType<typeof GoalField>>()
const planChoice = ref<'move' | 'stay' | null>(null)
const needsChoice = ref(false)
const startField = ref<InstanceType<typeof DateField>>()
const endField = ref<InstanceType<typeof DateField>>()
const firstChoice = ref<HTMLInputElement>()

const isEditMode = computed(() => props.mode === 'edit')
const modalTitle = computed(() => (isEditMode.value ? 'Edit trip' : 'New trip'))
const modalSubtitle = computed(() =>
  isEditMode.value
    ? 'Change the name, the dates, the currency or the destinations.'
    : 'Give the trip a name and dates. You can change them later.',
)
const submitLabel = computed(() => (isEditMode.value ? 'Save' : 'Create trip'))
const submittingLabel = computed(() =>
  isEditMode.value ? 'Saving…' : 'Creating…',
)

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      giveFocusBack = rememberOpener()
      if (props.mode === 'edit') {
        name.value = props.initialValues?.name ?? ''
        startDate.value = props.initialValues?.start_date ?? todayISO()
        endDate.value = props.initialValues?.end_date ?? tomorrowISO()
      } else {
        name.value = ''
        startDate.value = todayISO()
        endDate.value = tomorrowISO()
      }
      isEndChosen.value = props.mode === 'edit'
      fitting.value = { start: startDate.value, end: endDate.value }
      submitting.value = false
      currency.value = props.trip?.trip.home_currency ?? ''
      oldDestinations.value = (props.trip?.destinations ?? []).map(toDraft)
      destinations.value = oldDestinations.value
      question.value = undefined
      placing.value = undefined
      planChoice.value = null
      needsChoice.value = false
    }
  },
  { immediate: true },
)

/** The end goes along, so nobody gets a fault for a date that they did not choose. */
function chooseStart(next: string): void {
  const { start, end } = fitting.value
  // A corrected start brings the chosen end back, so a wrong tap moves nothing.
  if (isEndChosen.value && next <= end) {
    endDate.value = end
    fitting.value = { start: next, end }
  } else {
    endDate.value = addDaysISO(end, daysBetweenISO(start, next))
  }
  startDate.value = next
}

function chooseEnd(next: string): void {
  // The field also reports its old date, when the calendar closes without a choice.
  if (next === endDate.value) return
  isEndChosen.value = true
  endDate.value = next
  fitting.value = { start: startDate.value, end: next }
}

/**
 * How far the whole trip moves, or 0 if only one end changed. A trip also moves
 * when its new dates do not touch the old ones, whatever its new length is.
 */
const movedBy = computed(() => {
  const { start_date: oldStart, end_date: oldEnd } = props.initialValues
  if (!isEditMode.value || !props.hasPlan || !oldStart || !oldEnd) return 0
  if (!startDate.value || !endDate.value) return 0
  const start = daysBetweenISO(oldStart, startDate.value)
  const isSameLength = start === daysBetweenISO(oldEnd, endDate.value)
  const isApart = startDate.value > oldEnd || endDate.value < oldStart
  return isSameLength || isApart ? start : 0
})

// An answer belongs to the dates that the person saw. A save reads the dates and
// checks the answer in one step, so the old answer must go at once and not with the
// next update of the page.
watch(
  [startDate, endDate],
  () => {
    planChoice.value = null
    needsChoice.value = false
  },
  { flush: 'sync' },
)

const moveQuestion = computed(() => {
  const count = Math.abs(movedBy.value)
  const days = count === 1 ? '1 day' : `${count} days`
  const direction = movedBy.value > 0 ? 'later' : 'earlier'
  return `Your trip moves ${days} ${direction}. What about your stops?`
})

// Re-enable the submit button when the parent reports a failure.
watch(
  () => props.errorMessage,
  (msg) => {
    if (msg) submitting.value = false
  },
)

function close(): void {
  if (submitting.value || deleting.value) return
  if (panel.value?.removed) return emit('deleted')
  if (placing.value) return leaveMap()
  if (question.value) {
    question.value = undefined
    void nextTick(() => deleteButton.value?.focus())
    return
  }
  tryClose()
}

/** The words of the form. The key of a destination is no word of a person. */
const wordsOf = (): string =>
  JSON.stringify([
    name.value,
    startDate.value,
    endDate.value,
    currency.value,
    destinations.value.map((one) => [one.id, one.name, one.country, one.place]),
  ])
const opened = ref('')
watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) opened.value = wordsOf()
  },
  { immediate: true },
)
const { asksToLeave, tryClose, stay, leave } = useLeaveQuestion({
  isChanged: () =>
    props.open &&
    (wordsOf() !== opened.value ||
      goalField.value?.hasText() ||
      [startField, endField].some((field) => field.value?.hasTypedDate())),
  isSaving: () => submitting.value,
  close: () => emit('close'),
})

/**
 * Reads both dates at the moment of the save, so the trip gets what the person
 * sees. A field with a wrong date shows its own message and stops the save.
 */
async function readDates(): Promise<boolean> {
  const oldStart = startDate.value
  const start = startField.value?.commit()
  // The end can move with a start that the person typed last. Its field sees it later.
  if (startDate.value !== oldStart) await nextTick()
  const end = endField.value?.commit(start ?? undefined)
  if (start && end) return true
  const wrongField = start ? endField.value : startField.value
  wrongField?.focus()
  return false
}

async function confirm(): Promise<void> {
  if (submitting.value || !name.value.trim()) return
  if (!(await readDates())) return
  goalField.value?.finish()
  if (destinationList.value?.check() === false) return
  if (movedBy.value !== 0 && planChoice.value === null) {
    needsChoice.value = true
    await nextTick()
    firstChoice.value?.focus()
    return
  }
  submitting.value = true
  emit('submit', {
    name: name.value.trim(),
    start_date: startDate.value,
    end_date: endDate.value,
    ...(movedBy.value !== 0 && planChoice.value === 'move'
      ? { move_by: movedBy.value }
      : {}),
    ...(destinationList.value || destinations.value.length > 0
      ? { destinations: changesOf(oldDestinations.value, destinations.value) }
      : {}),
    ...(currency.value !== (props.trip?.trip.home_currency ?? '')
      ? { currency: currency.value }
      : {}),
  })
}
</script>

<template>
  <TransitionRoot :show="open" as="template" @after-leave="giveFocusBack()">
    <Dialog class="new-trip-modal" @close="close">
      <TransitionChild
        as="template"
        enter="nt-enter"
        enter-from="nt-enter-from"
        enter-to="nt-enter-to"
        leave="nt-leave"
        leave-from="nt-leave-from"
        leave-to="nt-leave-to"
      >
        <div class="new-trip-modal__backdrop" aria-hidden="true" />
      </TransitionChild>

      <div
        ref="container"
        class="new-trip-modal__container paper-window__frame"
      >
        <TransitionChild
          as="template"
          enter="nt-panel-enter"
          enter-from="nt-panel-enter-from"
          enter-to="nt-panel-enter-to"
          leave="nt-panel-leave"
          leave-from="nt-panel-leave-from"
          leave-to="nt-panel-leave-to"
        >
          <DialogPanel
            v-if="question"
            class="paper-window paper-window--placed new-trip-modal__panel new-trip-modal__confirmation"
          >
            <DeleteTripPanel
              ref="panel"
              :trip="question"
              @busy="deleting = $event"
              @keep="close"
              @deleted="emit('deleted')"
            />
          </DialogPanel>
          <DialogPanel
            v-else
            class="paper-window paper-window--placed new-trip-modal__panel"
            :class="{ 'new-trip-modal__panel--map': placing }"
          >
            <PlaceOnMap
              v-if="placing && trip"
              :name="placing.draft.name"
              :slug="trip.trip.slug"
              :start="readPlace(placing.draft.place) ?? undefined"
              :around="placesAround"
              @take="leaveMap"
              @back="leaveMap()"
            />
            <!-- The form stays, so that each field keeps what the person typed. -->
            <form
              v-show="!placing"
              class="new-trip-modal__form"
              novalidate
              @submit.prevent="confirm"
            >
              <LeaveQuestion
                v-if="asksToLeave"
                class="new-trip-modal__ask"
                @stay="stay"
                @leave="leave"
              />
              <div ref="body" class="paper-body paper-fields">
                <div class="new-trip-modal__intro">
                  <component
                    :is="formHasTitle ? DialogTitle : 'h2'"
                    :as="formHasTitle ? 'h2' : undefined"
                    class="new-trip-modal__title"
                  >
                    {{ modalTitle }}
                  </component>
                  <p>{{ modalSubtitle }}</p>
                </div>

                <PaperMessage
                  v-if="errorMessage"
                  kind="alert"
                  aria-live="polite"
                >
                  {{ errorMessage }}
                </PaperMessage>

                <PaperSheet class="paper-fields">
                  <PaperField
                    v-model="name"
                    label="Name"
                    hand
                    type="text"
                    placeholder="for example Kyoto in winter"
                    required
                    autofocus
                    @focus="revealName"
                  />

                  <GoalField
                    v-if="!isEditMode"
                    ref="goalField"
                    v-model="destinations"
                  />

                  <!-- Keep each label separate from the buttons in its calendar. -->
                  <div class="paper-field">
                    <label for="trip-start">Start</label>
                    <DateField
                      ref="startField"
                      :model-value="startDate"
                      input-id="trip-start"
                      label="Start"
                      required
                      @update:model-value="chooseStart"
                    />
                  </div>
                  <div class="paper-field">
                    <label for="trip-end">End</label>
                    <DateField
                      ref="endField"
                      :model-value="endDate"
                      input-id="trip-end"
                      label="End"
                      :min="startDate"
                      :trip-start="startDate"
                      required
                      @update:model-value="chooseEnd"
                    />
                  </div>
                </PaperSheet>

                <fieldset v-if="movedBy !== 0" class="new-trip-modal__choice">
                  <legend>{{ moveQuestion }}</legend>
                  <label class="new-trip-modal__option">
                    <input
                      ref="firstChoice"
                      v-model="planChoice"
                      type="radio"
                      value="move"
                    />
                    <span>Move all stops with the trip</span>
                  </label>
                  <label class="new-trip-modal__option">
                    <input v-model="planChoice" type="radio" value="stay" />
                    <span>Keep each stop on its date</span>
                  </label>
                  <PaperMessage
                    v-if="needsChoice && planChoice === null"
                    kind="alert"
                  >
                    Choose what happens with your stops. Then save again.
                  </PaperMessage>
                  <small>Your bookings keep their own dates.</small>
                </fieldset>

                <PaperSheet v-if="isEditMode && trip">
                  <div class="paper-field">
                    <label for="trip-currency">Currency</label>
                    <select
                      id="trip-currency"
                      v-model="currency"
                      aria-describedby="trip-currency-help"
                    >
                      <option v-for="code in currencies" :key="code">
                        {{ code }}
                      </option>
                    </select>
                    <small id="trip-currency-help">
                      Tabiki offers it for a new price. The prices and the
                      budget that you have stay as they are.
                    </small>
                  </div>
                </PaperSheet>

                <DestinationList
                  v-if="isEditMode && trip"
                  ref="destinationList"
                  v-model="destinations"
                  @choose="(draft, opener) => (placing = { draft, opener })"
                />

                <!-- Below the fields, so that it takes no room from them. -->
                <button
                  v-if="isEditMode && trip"
                  ref="deleteButton"
                  type="button"
                  class="paper-button new-trip-modal__delete"
                  data-kind="quiet"
                  :disabled="submitting"
                  @click="question = trip"
                >
                  <FieldIcon name="delete" /> Delete trip
                </button>
              </div>

              <div class="paper-actions">
                <PaperButton :disabled="submitting" @click="close">
                  Cancel
                </PaperButton>
                <PaperButton
                  type="submit"
                  kind="primary"
                  :disabled="!name.trim()"
                  :busy="submitting"
                >
                  {{ submitting ? submittingLabel : submitLabel }}
                </PaperButton>
              </div>
            </form>
          </DialogPanel>
        </TransitionChild>
      </div>
    </Dialog>
  </TransitionRoot>
</template>

<style>
.new-trip-modal {
  position: fixed;
  inset: 0;
  z-index: 1000;
}

.new-trip-modal__backdrop {
  position: fixed;
  inset: 0;
  background: var(--color-scrim);
}

/* The keyboard of the phone leaves this height. */
.new-trip-modal .new-trip-modal__container {
  height: var(--trip-height, 100%);
}

/* The map takes all the height that the window can have. */
.new-trip-modal .new-trip-modal__panel--map {
  height: 100%;
}

.new-trip-modal__form {
  display: flex;
  flex-direction: column;
  min-height: 0;
  gap: var(--paper-section);
}

.new-trip-modal__ask {
  flex: none;
}

.new-trip-modal__intro {
  display: grid;
  gap: var(--paper-gap);
}

.new-trip-modal .new-trip-modal__title {
  font: var(--paper-title);
}

.new-trip-modal__intro p {
  color: var(--paper-quiet);
  text-wrap: balance;
}

/* The paper window supplies the side margins for both grids. */
.new-trip-modal .paper-sheet {
  margin-inline: 0;
  padding-inline: 0;
}

.new-trip-modal .new-trip-modal__delete:enabled {
  color: var(--paper-pen);
}

.new-trip-modal__choice {
  display: grid;
  gap: var(--paper-gap);
  min-width: 0;
}

.new-trip-modal__choice legend {
  margin-block-end: var(--paper-gap);
  font-weight: 700;
}

.new-trip-modal__option {
  display: flex;
  align-items: center;
  gap: var(--paper-gap);
  min-height: var(--paper-hit);
  accent-color: var(--paper-pen);
  cursor: pointer;
}

/* The confirmation replaces the form inside the same dialog. */
.new-trip-modal .new-trip-modal__confirmation {
  display: block;
  overflow: auto;
}

.new-trip-modal__confirmation .new-trip-modal__error {
  color: var(--paper-pen);
  margin-block-end: var(--paper-gap);
}

.nt-enter,
.nt-leave {
  transition: opacity var(--paper-turn) var(--paper-ease);
}
.nt-enter-from,
.nt-leave-to {
  opacity: 0;
}
.nt-enter-to,
.nt-leave-from {
  opacity: 1;
}

.nt-panel-enter {
  transition:
    opacity var(--paper-turn) var(--paper-ease),
    transform var(--paper-turn) var(--paper-ease);
}
.nt-panel-leave {
  transition:
    opacity var(--paper-press) var(--paper-ease),
    transform var(--paper-press) var(--paper-ease);
}
.nt-panel-enter-from,
.nt-panel-leave-to {
  opacity: 0;
  transform: translateY(var(--paper-gap)) scale(0.98);
}
.nt-panel-enter-to,
.nt-panel-leave-from {
  opacity: 1;
  transform: translateY(0) scale(1);
}

@media (prefers-reduced-motion: reduce) {
  .nt-panel-enter,
  .nt-panel-leave {
    transition: opacity var(--paper-press) var(--paper-ease);
  }
  .nt-panel-enter-from,
  .nt-panel-leave-to {
    transform: none;
  }
}
</style>
