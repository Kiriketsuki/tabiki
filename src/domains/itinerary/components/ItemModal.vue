<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import TimeField from '@/shared/ui/TimeField.vue'
import { FORM_CHECKS } from '@/shared/ui/form-checks'
import { PaperButton, PaperField, PaperMessage } from '@/shared/ui/paper'
import { computed, ref, watch, nextTick, provide } from 'vue'
import { useFocusReturn } from '@/shared/ui/use-focus-return'
import { Dialog, DialogPanel } from '@headlessui/vue'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { costStep } from '@/shared/stop-cost'
import type {
  PersistedDay,
  PersistedDestination,
} from '@/domains/trip/models/persisted'
import type { ItemType } from '@/lib/trkip-format/types/day'
import { useItemForm } from '../composables/useItemForm'
import type { ItemPayload } from '../composables/useItemForm'
import { useItemCrud } from '../composables/use-item-crud'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { useBookingStore } from '@/domains/booking/stores/booking-store'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import StopLeaf from './StopLeaf.vue'

const props = defineProps<{
  item: PersistedItem | null
  mode: 'view' | 'create'
  dayId: string | null
  days: readonly PersistedDay[]
}>()

const emit = defineEmits<{
  close: []
}>()

type ModalState = 'closed' | 'card' | 'editor'

const state = ref<ModalState>(
  props.mode === 'create' ? 'editor' : props.item ? 'card' : 'closed',
)

const showDeleteConfirm = ref(false)
const showDiscardConfirm = ref(false)

const context = useTripContextStore()

// Destructure form refs to top-level so Vue template auto-unwraps them correctly
const {
  dayId: formDayId,
  name: formName,
  type: formType,
  category: formCategory,
  timeStart: formTimeStart,
  timeEnd: formTimeEnd,
  duration: formDuration,
  locationName: formLocationName,
  costAmount: formCostAmount,
  costCurrency: formCostCurrency,
  booked: formBooked,
  notes: formNotes,
  errors: formErrors,
  isDirty,
  canSave,
  losesPlace,
  toPayload,
  toChanges,
  reset,
} = useItemForm(
  props.item ?? undefined,
  props.dayId ?? undefined,
  context.trip?.home_currency,
)

const crud = useItemCrud()
const { error: crudError } = crud
const readOnly = useTripReadOnly()
const bookingStore = useBookingStore()

const ITEM_TYPES: ItemType[] = [
  'activity',
  'meal',
  'transport',
  'stay',
  'shopping',
  'rest',
]

const destinationOptions = computed(() =>
  [...context.destinations].sort((a, b) => a.sort_order - b.sort_order),
)

function findUniqueDestinationIdByName(locationName: string): string {
  const normalizedName = locationName.trim().toLowerCase()
  if (!normalizedName) return ''

  const matches = destinationOptions.value.filter(
    (destination) => destination.name.trim().toLowerCase() === normalizedName,
  )
  return matches.length === 1 ? matches[0].id : ''
}

function findDestinationById(
  destinationId: string,
): PersistedDestination | undefined {
  return destinationOptions.value.find(
    (destination) => destination.id === destinationId,
  )
}

function resetSelectedDestination(): string {
  return findUniqueDestinationIdByName(props.item?.location?.name ?? '')
}

const selectedDestinationId = ref(resetSelectedDestination())

function handleDestinationSelection(): void {
  if (!selectedDestinationId.value) return

  const selectedDestination = findDestinationById(selectedDestinationId.value)
  if (selectedDestination) {
    formLocationName.value = selectedDestination.name
  }
}

const linkedBookings = computed(() => {
  if (!props.item) return []
  const links = context.bookingLinksByItemId.get(props.item.id) ?? []
  return links
    .map((link) =>
      bookingStore.bookings.find((booking) => booking.id === link.booking_id),
    )
    .filter((booking): booking is PersistedBooking => booking !== undefined)
})

const availableBookings = computed(() => {
  if (!props.item) return []
  const linkedIds = new Set(linkedBookings.value.map((booking) => booking.id))
  return bookingStore.bookings.filter((booking) => !linkedIds.has(booking.id))
})

async function toggleBookingLink(booking: PersistedBooking): Promise<void> {
  if (!props.item) return
  const currentItemIds = new Set(bookingStore.getLinkedItemIds(booking.id))
  if (currentItemIds.has(props.item.id)) {
    currentItemIds.delete(props.item.id)
  } else {
    currentItemIds.add(props.item.id)
  }
  try {
    await bookingStore.replaceLinkedItems(booking.id, [...currentItemIds])
  } catch {
    crudError.value = bookingStore.error
  }
}

function openEditor() {
  showDeleteConfirm.value = false
  crudError.value = null
  state.value = 'editor'
}

function tryClose() {
  // The back button of a phone closes the question first, and the words stay.
  if (showDiscardConfirm.value) return cancelDiscard()
  if (state.value === 'editor') {
    if (isDirty.value) {
      showDiscardConfirm.value = true
    } else {
      crudError.value = null
      state.value = props.item ? 'card' : 'closed'
      if (!props.item) emit('close')
    }
  } else {
    state.value = 'closed'
    emit('close')
  }
}

function confirmDiscard() {
  reset()
  selectedDestinationId.value = resetSelectedDestination()
  showDiscardConfirm.value = false
  crudError.value = null
  if (props.item) {
    state.value = 'card'
  } else {
    state.value = 'closed'
    emit('close')
  }
}

function cancelDiscard() {
  showDiscardConfirm.value = false
}

const checks = new Set<() => boolean>()
provide(FORM_CHECKS, checks)

async function handleSave() {
  // Each check reads its field, so ask them all and not only the first one.
  if ([...checks].map((check) => check()).includes(false)) return
  try {
    if (props.item) {
      const changes = toChanges()
      const newDayItems = changes.day_id
        ? (context.itemsByDayId.get(changes.day_id) ?? [])
        : null
      await crud.updateItem({
        id: props.item.id,
        ...changes,
        // A stop goes to the end of its new day.
        ...(newDayItems && { sort_order: newDayItems.length }),
      })
    } else {
      const payload: ItemPayload = toPayload()
      const dayItems = context.itemsByDayId.get(payload.day_id) ?? []
      await crud.createItem(payload, dayItems.length)
    }
    emit('close')
  } catch {
    // crudError is set by the composable — template displays it
  }
}

async function confirmDelete() {
  if (!props.item) return
  try {
    await crud.deleteItem(props.item.id)
    emit('close')
  } catch {
    showDeleteConfirm.value = false
  }
}

const itemDay = computed(() =>
  props.days.find((day) => day.id === props.item?.day_id),
)

const windowName = computed(() => {
  if (state.value !== 'editor') return props.item?.name
  return props.item ? 'Edit stop' : 'New stop'
})

useFocusReturn()

// The control with the focus often goes away, so the next one takes it. The old
// state stays for its fade, so the search stays inside the new state.
const panel = ref<HTMLElement | null>(null)
async function focusInState(selector: string): Promise<void> {
  await nextTick()
  const inState = selector
    .split(', ')
    .map((part) => `[data-state="${state.value}"] ${part}`)
  panel.value?.querySelector<HTMLElement>(inState.join(', '))?.focus()
}
watch(state, () => focusInState('button:not(:disabled), input, select'))
watch(showDeleteConfirm, (asked) =>
  focusInState(`[data-focus="${asked ? 'delete-cancel' : 'delete'}"]`),
)
watch(showDiscardConfirm, (asked) => {
  if (asked) void focusInState('[data-focus="discard-cancel"]')
})
</script>

<template>
  <!-- The panel holds both states and their backdrops. So a tap outside the
       panels stays in the window, and each state decides what it does. -->
  <Dialog
    :open="state !== 'closed'"
    class="stop-window"
    :aria-label="windowName"
    @close="tryClose"
  >
    <DialogPanel>
      <div ref="panel">
        <!-- Card state -->
        <Transition name="modal-fade">
          <div
            v-if="state === 'card' && item"
            data-state="card"
            class="stop-window__state"
          >
            <div class="stop-window__backdrop" @click="tryClose" />
            <div class="paper-window stop-window__leaf" @click.stop>
              <StopLeaf
                :item="item"
                :day="itemDay"
                :linked="linkedBookings"
                :available="availableBookings"
                @close="tryClose"
                @toggle="toggleBookingLink"
              />

              <PaperMessage v-if="crudError" kind="alert">
                {{ crudError }}
              </PaperMessage>

              <footer v-if="!readOnly">
                <template v-if="!showDeleteConfirm">
                  <PaperButton
                    kind="quiet"
                    class="stop-window__delete"
                    data-focus="delete"
                    @click="showDeleteConfirm = true"
                  >
                    <FieldIcon name="delete" /> Delete
                  </PaperButton>
                  <PaperButton
                    kind="primary"
                    class="stop-window__main"
                    @click="openEditor"
                  >
                    <FieldIcon name="builder" /> Edit
                  </PaperButton>
                </template>
                <template v-else>
                  <span class="stop-window__question">Delete this stop?</span>
                  <PaperButton
                    data-focus="delete-cancel"
                    @click="showDeleteConfirm = false"
                  >
                    <FieldIcon name="close" /> Cancel
                  </PaperButton>
                  <PaperButton
                    class="stop-window__delete"
                    data-focus="delete-stop"
                    @click="confirmDelete"
                  >
                    <FieldIcon name="check" /> Delete stop
                  </PaperButton>
                </template>
              </footer>
            </div>
          </div>
        </Transition>

        <!-- Editor state -->
        <Transition name="modal-fade">
          <div
            v-if="state === 'editor'"
            data-state="editor"
            class="stop-window__state"
          >
            <div class="stop-window__backdrop" />
            <div class="paper-window stop-window__leaf" @click.stop>
              <header class="paper-signs">
                <PaperButton kind="quiet" @click="tryClose">
                  <FieldIcon name="back" /> Back
                </PaperButton>
                <strong>{{ item ? 'Edit stop' : 'New stop' }}</strong>
                <PaperButton
                  kind="primary"
                  :disabled="!canSave"
                  @click="handleSave"
                >
                  <FieldIcon name="check" /> Save
                </PaperButton>
              </header>

              <div v-if="showDiscardConfirm" class="stop-window__ask">
                <span class="stop-window__question">Leave without saving?</span>
                <PaperButton data-focus="discard-cancel" @click="cancelDiscard">
                  <FieldIcon name="close" /> Cancel
                </PaperButton>
                <PaperButton
                  class="stop-window__delete"
                  @click="confirmDiscard"
                >
                  Leave
                </PaperButton>
              </div>

              <PaperMessage v-if="crudError" kind="alert">
                {{ crudError }}
                <template #action>
                  <PaperButton kind="quiet" @click="crudError = null">
                    <FieldIcon name="close" /> Close
                  </PaperButton>
                </template>
              </PaperMessage>

              <div class="paper-body">
                <div class="paper-field">
                  <label for="stop-day">Day</label>
                  <select id="stop-day" v-model="formDayId">
                    <option value="">Choose a day</option>
                    <option v-for="d in days" :key="d.id" :value="d.id">
                      Day {{ d.day_number }}{{ d.title ? ` · ${d.title}` : '' }}
                    </option>
                  </select>
                  <p v-if="formErrors['dayId']" role="alert">
                    {{ formErrors['dayId'] }}
                  </p>
                </div>

                <PaperField
                  id="stop-name"
                  v-model="formName"
                  label="Name"
                  type="text"
                  placeholder="Name of the stop"
                  :error="formErrors['name']"
                />

                <div class="paper-field" role="group" aria-label="Kind of stop">
                  <small>Kind of stop</small>
                  <div class="paper-choice stop-window__kinds">
                    <button
                      v-for="t in ITEM_TYPES"
                      :key="t"
                      type="button"
                      :aria-pressed="formType === t"
                      @click="formType = t"
                    >
                      <FieldIcon :name="t" /> {{ t }}
                    </button>
                  </div>
                </div>

                <PaperField
                  id="stop-theme"
                  v-model="formCategory"
                  label="Theme"
                  type="text"
                  placeholder="for example sightseeing"
                />

                <div class="stop-window__pair">
                  <TimeField
                    v-model="formTimeStart"
                    input-id="stop-start"
                    label="Start"
                  />
                  <div>
                    <TimeField
                      v-model="formTimeEnd"
                      input-id="stop-end"
                      label="End"
                      :invalid="!!formErrors['timeEnd']"
                      :described-by="
                        formErrors['timeEnd']
                          ? 'item-time-end-error'
                          : undefined
                      "
                    />
                    <p
                      id="item-time-end-error"
                      class="stop-window__error"
                      aria-live="polite"
                    >
                      {{ formErrors['timeEnd'] }}
                    </p>
                  </div>
                </div>

                <div class="paper-field">
                  <label for="stop-minutes">How long, in minutes</label>
                  <input
                    id="stop-minutes"
                    v-model.number="formDuration"
                    type="number"
                    min="0"
                    placeholder="Tabiki works it out"
                  />
                </div>

                <div class="paper-field">
                  <label for="stop-destination">Take the place from</label>
                  <select
                    id="stop-destination"
                    v-model="selectedDestinationId"
                    data-testid="destination-picker"
                    @change="handleDestinationSelection"
                  >
                    <option value="">No destination</option>
                    <option
                      v-for="destination in destinationOptions"
                      :key="destination.id"
                      :value="destination.id"
                    >
                      {{ destination.name }}
                    </option>
                  </select>
                </div>

                <div class="paper-field">
                  <label for="stop-place">Place</label>
                  <input
                    id="stop-place"
                    v-model="formLocationName"
                    data-testid="location-input"
                    type="text"
                    placeholder="Name of the place"
                  />
                  <small v-if="losesPlace" role="status">
                    Tabiki removes the old address, and the stop leaves the map.
                  </small>
                </div>

                <div class="stop-window__pair">
                  <div class="paper-field">
                    <label for="stop-price">Price</label>
                    <input
                      id="stop-price"
                      v-model="formCostAmount"
                      type="number"
                      inputmode="decimal"
                      min="0"
                      :step="costStep(formCostCurrency)"
                      placeholder="0"
                    />
                    <p v-if="formErrors['costAmount']" role="alert">
                      {{ formErrors['costAmount'] }}
                    </p>
                  </div>
                  <PaperField
                    id="stop-currency"
                    v-model="formCostCurrency"
                    label="Currency"
                    type="text"
                    maxlength="3"
                    placeholder="USD"
                  />
                </div>

                <label for="booked-toggle" class="stop-window__check">
                  <input
                    id="booked-toggle"
                    v-model="formBooked"
                    type="checkbox"
                  />
                  Booked
                </label>

                <div class="paper-field">
                  <label for="stop-notes">Notes</label>
                  <textarea
                    id="stop-notes"
                    v-model="formNotes"
                    class="tabiki-hand"
                    rows="3"
                    placeholder="Notes"
                  />
                </div>
              </div>
            </div>
          </div>
        </Transition>
      </div>
    </DialogPanel>
  </Dialog>
</template>

<style>
/* The dialog renders in the body of the page, so a scoped rule does not reach it. */
.stop-window,
.stop-window__state,
.stop-window__backdrop {
  position: fixed;
  inset: 0;
}

.stop-window {
  z-index: 50;
}

.stop-window__state {
  display: flex;
  padding-block: calc(var(--paper-margin) + env(safe-area-inset-top))
    calc(var(--paper-margin) + var(--safe-bottom));
}

.stop-window__backdrop {
  background: var(--color-scrim);
}

/* The state already clears the edges of the phone. */
.stop-window .stop-window__leaf {
  --leaf-bottom: 0%;
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--paper-gap);
  margin: auto;
  max-height: 100%;
}

/* The buttons keep their words, and the title takes two lines first. */
.stop-window__leaf > .paper-signs > strong {
  overflow-wrap: break-word;
  text-align: center;
}

.stop-window__main {
  flex: 1;
  max-width: 50%;
  font-weight: 700;
}

.stop-window__delete:enabled {
  color: var(--paper-pen);
}

.stop-window__question {
  flex: 1;
}

.stop-window__ask {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--paper-gap);
}

.stop-window__pair {
  display: grid;
  align-items: start;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--paper-margin);
}

/* The arrows of the browser have a colour of their own. */
.stop-window input[type='number'] {
  appearance: textfield;
}

.stop-window input[type='number']::-webkit-inner-spin-button {
  appearance: none;
}

.stop-window .stop-window__kinds {
  /* Three columns, or fewer when the sign and the longest word do not fit. */
  grid-template-columns: repeat(
    auto-fit,
    minmax(
      max(
        var(--paper-section) + var(--paper-unit) + 3 * var(--paper-number),
        (100% - 2 * var(--paper-gap)) / 3
      ),
      1fr
    )
  );
}

.stop-window__kinds > button {
  text-transform: capitalize;
}

/* A screen reader waits for the message here, so it stays without taking room. */
.stop-window__error:empty {
  position: absolute;
}

.stop-window__error {
  color: var(--paper-pen);
  font: var(--paper-small);
}

.stop-window__check {
  display: flex;
  align-items: center;
  gap: var(--paper-gap);
  min-height: var(--paper-hit);
  accent-color: var(--paper-pen);
  cursor: pointer;
}

.stop-window__check > input {
  width: var(--space-5);
  height: var(--space-5);
}

.stop-window .modal-fade-enter-active,
.stop-window .modal-fade-leave-active {
  transition: opacity var(--paper-turn) var(--paper-ease);
}

.stop-window .modal-fade-enter-from,
.stop-window .modal-fade-leave-to {
  opacity: 0;
}
</style>
