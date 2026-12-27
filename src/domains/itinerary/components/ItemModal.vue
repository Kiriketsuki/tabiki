<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import {
  bookingStatusText,
  bookingTypeText,
} from '@/domains/booking/services/booking-words'
import { computed, ref, watch, nextTick, onUnmounted } from 'vue'
import { Dialog, DialogPanel } from '@headlessui/vue'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { toCurrencyCode } from '@/shared/currency-options'
import { costAmountText, costStep } from '@/shared/stop-cost'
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
import BookingCode from '@/domains/booking/components/BookingCode.vue'
import { useBookingStore } from '@/domains/booking/stores/booking-store'
import type { PersistedBooking } from '@/domains/booking/models/persisted'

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
} = useItemForm(props.item ?? undefined, props.dayId ?? undefined)

const crud = useItemCrud()
const { error: crudError } = crud
const context = useTripContextStore()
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

const TYPE_BADGE_CLASSES: Record<ItemType, string> = {
  activity: 'bg-bg text-accent-info',
  meal: 'bg-bg text-accent-primary',
  transport: 'bg-bg text-pencil',
  stay: 'bg-bg text-accent-success',
  shopping: 'bg-bg text-accent-decorative',
  rest: 'bg-bg text-ink-dim',
}

function typeBadge(t: ItemType): string {
  return TYPE_BADGE_CLASSES[t] ?? 'bg-bg text-ink-dim'
}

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

async function handleSave() {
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

const windowName = computed(() => {
  if (state.value !== 'editor') return props.item?.name
  return props.item ? 'Edit stop' : 'New stop'
})

// The focus goes back to the stop row that opened the window. Headless UI
// drops it when Escape closes the window.
const opener = document.activeElement as HTMLElement | null
onUnmounted(() => {
  setTimeout(() => {
    if (opener?.isConnected) opener.focus()
  })
})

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
    class="fixed inset-0 z-50"
    :aria-label="windowName"
    @close="tryClose"
  >
    <DialogPanel>
      <div ref="panel">
        <!-- Card state -->
        <Transition name="modal-fade">
          <div
            v-if="state === 'card'"
            data-state="card"
            class="fixed inset-0 z-50 flex items-center justify-center"
          >
            <!-- Backdrop -->
            <div class="absolute inset-0 bg-scrim" @click="tryClose" />

            <!-- Card panel -->
            <div
              class="relative z-10 w-full max-w-md mx-4 max-h-[90dvh] overflow-y-auto overscroll-contain rounded-xl border border-border bg-card shadow-lg"
              @click.stop
            >
              <!-- Header -->
              <div class="px-5 pt-5 pb-3">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <h2 class="text-lg font-semibold text-ink">
                      {{ item?.name }}
                    </h2>
                    <span
                      class="mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium capitalize"
                      :class="typeBadge(item?.type ?? 'activity')"
                    >
                      {{ item?.type }}
                    </span>
                  </div>
                  <button
                    class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-dim hover:bg-bg hover:text-ink transition-colors"
                    aria-label="Close"
                    @click="tryClose"
                  >
                    <FieldIcon name="close" />
                  </button>
                </div>
              </div>

              <!-- Details -->
              <div class="px-5 pb-4 space-y-2 text-sm text-ink-dim">
                <div
                  v-if="item?.time_start || item?.time_end"
                  class="flex gap-1"
                >
                  <span class="font-medium text-ink">Time:</span>
                  <span
                    >{{ item?.time_start ?? '—' }} –
                    {{ item?.time_end ?? '—' }}</span
                  >
                  <span v-if="item?.duration" class="text-ink-dim"
                    >({{ item.duration }} min)</span
                  >
                </div>
                <div v-if="item?.location?.name" class="flex gap-1">
                  <span class="font-medium text-ink">Place:</span>
                  <span>{{ item.location.name }}</span>
                </div>
                <div v-if="item?.location?.address" class="flex gap-1">
                  <span class="font-medium text-ink">Address:</span>
                  <span>{{ item.location.address }}</span>
                </div>
                <div v-if="item?.cost" class="flex gap-1">
                  <span class="font-medium text-ink">Price:</span>
                  <span
                    >{{ costAmountText(item.cost) }}
                    {{ toCurrencyCode(item.cost.currency) }}</span
                  >
                </div>
                <div class="flex gap-1">
                  <span
                    ><FieldIcon :name="item?.booked ? 'check' : 'close'" />
                    {{ item?.booked ? 'Booked' : 'Not booked' }}</span
                  >
                </div>
                <div v-if="item?.category" class="flex gap-1">
                  <span class="font-medium text-ink">Theme:</span>
                  <span>{{ item.category }}</span>
                </div>
                <div v-if="item?.notes">
                  <span class="font-medium text-ink">Notes:</span>
                  <p class="whitespace-pre-line text-ink">{{ item.notes }}</p>
                </div>
              </div>

              <div class="border-t border-border px-5 py-4 space-y-3">
                <div class="flex items-center justify-between gap-3">
                  <div>
                    <h3 class="text-sm font-semibold text-ink">
                      <FieldIcon name="booking" /> Bookings
                    </h3>
                    <p v-if="!readOnly" class="text-xs text-ink-dim">
                      Add the bookings that belong to this stop.
                    </p>
                  </div>
                </div>

                <div v-if="linkedBookings.length > 0" class="space-y-2">
                  <div
                    v-for="booking in linkedBookings"
                    :key="booking.id"
                    class="flex items-center justify-between rounded-lg border border-border px-3 py-2"
                  >
                    <div>
                      <p class="text-sm font-medium text-ink">
                        {{ booking.name }}
                      </p>
                      <p class="text-xs text-ink-dim">
                        {{ bookingTypeText(booking.type) }} ·
                        {{ bookingStatusText(booking.status) }}
                      </p>
                      <BookingCode v-if="readOnly" :booking="booking" />
                    </div>
                    <button
                      v-if="!readOnly"
                      class="rounded-lg px-3 py-1.5 text-xs font-medium text-accent-danger hover:bg-accent-danger/10"
                      @click="toggleBookingLink(booking)"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <p v-else class="text-sm text-ink-dim">
                  <FieldIcon name="empty" /> No bookings yet.
                </p>

                <div
                  v-if="!readOnly && availableBookings.length > 0"
                  class="space-y-2"
                >
                  <p
                    class="text-xs font-semibold uppercase tracking-[0.18em] text-ink-dim"
                  >
                    Other bookings
                  </p>
                  <div
                    v-for="booking in availableBookings"
                    :key="booking.id"
                    class="flex items-center justify-between rounded-lg border border-dashed border-border px-3 py-2"
                  >
                    <div>
                      <p class="text-sm font-medium text-ink">
                        {{ booking.name }}
                      </p>
                      <p class="text-xs text-ink-dim">
                        {{ bookingTypeText(booking.type) }} ·
                        {{ bookingStatusText(booking.status) }}
                      </p>
                    </div>
                    <button
                      class="rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-card"
                      @click="toggleBookingLink(booking)"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>

              <!-- Error banner (delete failure) -->
              <div
                v-if="crudError"
                class="border-t border-rule bg-accent-danger/10 px-5 py-2 text-sm text-accent-danger"
              >
                {{ crudError }}
              </div>

              <!-- Actions -->
              <div
                v-if="!readOnly"
                class="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3"
              >
                <template v-if="!showDeleteConfirm">
                  <button
                    class="rounded-lg border border-accent-danger bg-accent-danger/10 px-3 py-1.5 text-sm font-medium text-accent-danger hover:bg-bg transition-colors"
                    data-focus="delete"
                    @click="showDeleteConfirm = true"
                  >
                    <FieldIcon name="delete" /> Delete
                  </button>
                  <button
                    class="rounded-lg bg-accent-primary px-4 py-1.5 text-sm font-medium text-on-accent hover:brightness-95 transition-colors"
                    @click="openEditor"
                  >
                    <FieldIcon name="builder" /> Edit
                  </button>
                </template>
                <template v-else>
                  <span class="text-sm text-ink-dim">Delete this stop?</span>
                  <div class="flex gap-2">
                    <button
                      class="whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium text-ink hover:bg-bg transition-colors"
                      data-focus="delete-cancel"
                      @click="showDeleteConfirm = false"
                    >
                      <FieldIcon name="close" /> Cancel
                    </button>
                    <button
                      class="whitespace-nowrap rounded-lg bg-accent-danger px-3 py-1.5 text-sm font-medium text-on-accent hover:brightness-95 transition-colors"
                      @click="confirmDelete"
                    >
                      <FieldIcon name="check" /> Delete stop
                    </button>
                  </div>
                </template>
              </div>
            </div>
          </div>
        </Transition>

        <!-- Editor state -->
        <Transition name="modal-fade">
          <div
            v-if="state === 'editor'"
            data-state="editor"
            class="fixed inset-0 z-50 flex items-center justify-center"
          >
            <!-- Backdrop -->
            <div class="absolute inset-0 bg-scrim" />

            <!-- Editor panel -->
            <div
              class="relative z-10 w-full max-w-lg mx-4 max-h-[90vh] flex flex-col rounded-xl border border-border bg-card shadow-lg"
              @click.stop
            >
              <!-- Editor header -->
              <div
                class="flex items-center justify-between border-b border-border px-5 py-3 shrink-0"
              >
                <button
                  class="flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-ink-dim hover:bg-bg hover:text-ink transition-colors"
                  @click="tryClose"
                >
                  <FieldIcon name="back" /> Back
                </button>
                <span class="text-sm font-medium text-ink">
                  {{ item ? 'Edit stop' : 'New stop' }}
                </span>
                <button
                  class="rounded-lg bg-accent-primary px-4 py-1.5 text-sm font-medium text-on-accent hover:brightness-95 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  :disabled="!canSave"
                  @click="handleSave"
                >
                  <FieldIcon name="check" /> Save
                </button>
              </div>

              <!-- Discard confirmation bar -->
              <div
                v-if="showDiscardConfirm"
                class="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-accent-primary/10 px-5 py-2.5 shrink-0"
              >
                <span class="text-sm text-accent-primary"
                  >Leave without saving?</span
                >
                <div class="flex gap-2">
                  <button
                    class="whitespace-nowrap rounded-lg px-3 py-1 text-sm font-medium text-ink hover:bg-bg transition-colors"
                    data-focus="discard-cancel"
                    @click="cancelDiscard"
                  >
                    <FieldIcon name="close" /> Cancel
                  </button>
                  <button
                    class="whitespace-nowrap rounded-lg bg-accent-danger px-3 py-1 text-sm font-medium text-on-accent hover:brightness-95 transition-colors"
                    @click="confirmDiscard"
                  >
                    Leave
                  </button>
                </div>
              </div>

              <!-- Error banner (save failure) -->
              <div
                v-if="crudError"
                class="flex items-center justify-between border-b border-rule bg-accent-danger/10 px-5 py-2.5 shrink-0"
              >
                <span class="text-sm text-accent-danger">{{ crudError }}</span>
                <button
                  class="text-sm font-medium text-accent-danger hover:underline transition-colors"
                  @click="crudError = null"
                >
                  <FieldIcon name="close" /> Close
                </button>
              </div>

              <!-- Form body -->
              <div class="flex-1 overflow-y-auto px-5 py-4 space-y-3">
                <!-- Day -->
                <div>
                  <label
                    for="stop-day"
                    class="block text-sm font-medium text-ink mb-1"
                    >Day</label
                  >
                  <select
                    id="stop-day"
                    v-model="formDayId"
                    class="w-full rounded-lg border border-edge px-3 py-2 text-sm text-ink focus:border-accent-primary focus:outline-none"
                  >
                    <option value="">Choose a day</option>
                    <option v-for="d in days" :key="d.id" :value="d.id">
                      Day {{ d.day_number }}{{ d.title ? ` · ${d.title}` : '' }}
                    </option>
                  </select>
                  <p
                    v-if="formErrors['dayId']"
                    class="mt-1 text-xs text-accent-danger"
                  >
                    {{ formErrors['dayId'] }}
                  </p>
                </div>

                <!-- Name -->
                <div>
                  <label
                    for="stop-name"
                    class="block text-sm font-medium text-ink mb-1"
                    >Name</label
                  >
                  <input
                    id="stop-name"
                    v-model="formName"
                    type="text"
                    placeholder="Name of the stop"
                    class="w-full rounded-lg border border-edge px-3 py-2 text-sm text-ink focus:border-accent-primary focus:outline-none"
                  />
                  <p
                    v-if="formErrors['name']"
                    class="mt-1 text-xs text-accent-danger"
                  >
                    {{ formErrors['name'] }}
                  </p>
                </div>

                <!-- Type -->
                <div>
                  <label class="block text-sm font-medium text-ink mb-1"
                    >Kind of stop</label
                  >
                  <div class="flex flex-wrap gap-1.5">
                    <button
                      v-for="t in ITEM_TYPES"
                      :key="t"
                      type="button"
                      class="rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors"
                      :class="
                        formType === t
                          ? 'border-accent-primary bg-accent-primary text-on-accent'
                          : 'border-edge bg-bg text-ink-dim hover:bg-card'
                      "
                      @click="formType = t"
                    >
                      {{ t }}
                    </button>
                  </div>
                </div>

                <!-- Category -->
                <div>
                  <label
                    for="stop-theme"
                    class="block text-sm font-medium text-ink mb-1"
                    >Theme</label
                  >
                  <input
                    id="stop-theme"
                    v-model="formCategory"
                    type="text"
                    placeholder="for example sightseeing"
                    class="w-full rounded-lg border border-edge px-3 py-2 text-sm text-ink focus:border-accent-primary focus:outline-none"
                  />
                </div>

                <!-- Time range -->
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      for="stop-start"
                      class="block text-sm font-medium text-ink mb-1"
                      >Start</label
                    >
                    <input
                      id="stop-start"
                      v-model="formTimeStart"
                      type="time"
                      class="w-full rounded-lg border border-edge px-3 py-2 text-sm text-ink focus:border-accent-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      for="stop-end"
                      class="block text-sm font-medium text-ink mb-1"
                      >End</label
                    >
                    <input
                      id="stop-end"
                      v-model="formTimeEnd"
                      :aria-invalid="Boolean(formErrors['timeEnd'])"
                      :aria-describedby="
                        formErrors['timeEnd']
                          ? 'item-time-end-error'
                          : undefined
                      "
                      type="time"
                      class="w-full rounded-lg border border-edge px-3 py-2 text-sm text-ink focus:border-accent-primary focus:outline-none"
                    />
                    <p
                      id="item-time-end-error"
                      aria-live="polite"
                      class="mt-1 min-h-[2lh] text-xs text-accent-danger"
                    >
                      {{ formErrors['timeEnd'] }}
                    </p>
                  </div>
                </div>

                <!-- Duration -->
                <div>
                  <label
                    for="stop-minutes"
                    class="block text-sm font-medium text-ink mb-1"
                    >How long, in minutes</label
                  >
                  <input
                    id="stop-minutes"
                    v-model.number="formDuration"
                    type="number"
                    min="0"
                    placeholder="Tabiki works it out"
                    class="w-full rounded-lg border border-edge px-3 py-2 text-sm text-ink focus:border-accent-primary focus:outline-none"
                  />
                </div>

                <!-- Location -->
                <div>
                  <label
                    for="stop-destination"
                    class="block text-sm font-medium text-ink mb-1"
                    >Take the place from</label
                  >
                  <select
                    id="stop-destination"
                    v-model="selectedDestinationId"
                    data-testid="destination-picker"
                    class="mb-3 w-full rounded-lg border border-edge px-3 py-2 text-sm text-ink focus:border-accent-primary focus:outline-none"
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
                  <label
                    for="stop-place"
                    class="block text-sm font-medium text-ink mb-1"
                    >Place</label
                  >
                  <input
                    id="stop-place"
                    v-model="formLocationName"
                    data-testid="location-input"
                    type="text"
                    placeholder="Name of the place"
                    class="w-full rounded-lg border border-edge px-3 py-2 text-sm text-ink focus:border-accent-primary focus:outline-none"
                  />
                  <p
                    v-if="losesPlace"
                    class="mt-1 text-xs text-ink-dim"
                    role="status"
                  >
                    Tabiki removes the old address, and the stop leaves the map.
                  </p>
                </div>

                <!-- Cost -->
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-sm font-medium text-ink mb-1"
                      >Price</label
                    >
                    <input
                      v-model="formCostAmount"
                      type="number"
                      inputmode="decimal"
                      min="0"
                      :step="costStep(formCostCurrency)"
                      placeholder="0"
                      class="w-full rounded-lg border border-edge px-3 py-2 text-sm text-ink focus:border-accent-primary focus:outline-none"
                    />
                    <p
                      v-if="formErrors['costAmount']"
                      class="mt-1 text-xs text-accent-danger"
                    >
                      {{ formErrors['costAmount'] }}
                    </p>
                  </div>
                  <div>
                    <label class="block text-sm font-medium text-ink mb-1"
                      >Currency</label
                    >
                    <input
                      v-model="formCostCurrency"
                      type="text"
                      maxlength="3"
                      placeholder="USD"
                      class="w-full rounded-lg border border-edge px-3 py-2 text-sm text-ink focus:border-accent-primary focus:outline-none"
                    />
                  </div>
                </div>

                <!-- Booked -->
                <div class="flex items-center gap-3">
                  <input
                    id="booked-toggle"
                    v-model="formBooked"
                    type="checkbox"
                    class="h-4 w-4 rounded border-edge accent-accent-primary focus:ring-accent-primary"
                  />
                  <label
                    for="booked-toggle"
                    class="text-sm font-medium text-ink"
                    >Booked</label
                  >
                </div>

                <!-- Notes -->
                <div>
                  <label class="block text-sm font-medium text-ink mb-1"
                    >Notes</label
                  >
                  <textarea
                    v-model="formNotes"
                    rows="3"
                    placeholder="Notes"
                    class="w-full rounded-lg border border-edge px-3 py-2 text-sm text-ink focus:border-accent-primary focus:outline-none resize-none"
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

<style scoped>
.modal-fade-enter-active,
.modal-fade-leave-active {
  transition:
    opacity var(--motion-panel) var(--ease-enter),
    transform var(--motion-panel) var(--ease-enter);
}

.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
  transform: scale(0.95);
}

.modal-fade-enter-to,
.modal-fade-leave-from {
  opacity: 1;
  transform: scale(1);
}
</style>
