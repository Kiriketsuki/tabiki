<script setup lang="ts">
import {
  PaperButton,
  PaperField,
  PaperFold,
  PaperSheet,
} from '@/shared/ui/paper'
import { computed, nextTick, reactive, ref, useTemplateRef, watch } from 'vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import type {
  ActivityDetails,
  BookingStatus,
  BookingType,
  FlightDetails,
  GenericDetails,
  HotelDetails,
  RestaurantDetails,
} from '@/domains/booking/models/booking-types'
import { BOOKING_TYPES } from '@/domains/booking/models/booking-types'
import type { BookingWriteInput } from '@/domains/booking/services/BookingService'
import {
  bookingStatusText,
  bookingTypeText,
} from '@/domains/booking/services/booking-words'
import { emptyDetails } from '@/domains/booking/services/booking-for-stop'
import {
  MOMENT_LABELS,
  momentsOf,
  isOddTime,
  timeLabelOf,
  withEmptyMomentsFilled,
  withMoment,
} from '@/domains/booking/services/booking-moments'
import FlightFields from './FlightFields.vue'
import HotelFields from './HotelFields.vue'
import ActivityFields from './ActivityFields.vue'
import RestaurantFields from './RestaurantFields.vue'
import GenericFields from './GenericFields.vue'
import BookingLinkPicker from './BookingLinkPicker.vue'
import BookingDateTime from './BookingDateTime.vue'
import { provideFormChecks } from '@/shared/ui/form-checks'
import { toCurrencyCode } from '@/shared/currency-options'

type Mutable<T> = {
  -readonly [K in keyof T]: T[K]
}

type MutableBookingDetails =
  | Mutable<FlightDetails>
  | Mutable<HotelDetails>
  | Mutable<ActivityDetails>
  | Mutable<RestaurantDetails>
  | Mutable<GenericDetails>

interface FormState {
  type: BookingType
  status: BookingStatus
  name: string
  confirmation_code: string
  provider: string
  date_start: string
  date_end: string
  cost_amount: string
  cost_currency: string
  notes: string
  details: MutableBookingDetails
  linkedItemIds: string[]
}

const EXAMPLES: Readonly<Record<BookingType, string>> = {
  flight: 'Flight to Lisbon',
  hotel: 'Hotel in Lisbon',
  activity: 'Visit to the aquarium',
  restaurant: 'Dinner in Alfama',
  generic: 'Train to Porto',
}

const props = defineProps<{
  tripId: string
  booking?: PersistedBooking | null
  linkedItemIds?: readonly string[]
  items: readonly PersistedItem[]
  days: readonly PersistedDay[]
  submitLabel?: string
  statusOptions?: readonly BookingStatus[]
  defaultCurrency?: string
}>()

const emit = defineEmits<{
  save: [payload: BookingWriteInput, linkedItemIds: string[]]
  cancel: []
}>()

function buildState(): FormState {
  const booking = props.booking
  return {
    type: booking?.type ?? 'generic',
    status: booking?.status ?? 'pending',
    name: booking?.name ?? '',
    confirmation_code: booking?.confirmation_code ?? '',
    provider: booking?.provider ?? '',
    date_start: booking?.date_start ?? '',
    date_end: booking?.date_end ?? '',
    cost_amount:
      booking?.cost_amount != null ? String(booking.cost_amount) : '',
    cost_currency:
      booking?.cost_currency ?? (booking ? '' : (props.defaultCurrency ?? '')),
    notes: booking?.notes ?? '',
    details:
      (booking?.details as MutableBookingDetails | undefined) ??
      emptyDetails(booking?.type ?? 'generic'),
    linkedItemIds: [...(props.linkedItemIds ?? [])],
  }
}

const state = reactive<FormState>(buildState())

const fields = provideFormChecks()

watch(
  () => [props.booking, props.linkedItemIds, props.defaultCurrency],
  () => {
    Object.assign(state, buildState())
  },
  { immediate: true },
)

watch(
  () => state.type,
  (next, previous) => {
    if (next !== previous) {
      state.details = emptyDetails(next)
    }
  },
)

/** The kind gives the words, and one field stands for both places in the data. */
const labels = computed(() => MOMENT_LABELS[state.type])
const momentField = (edge: 'start' | 'end') =>
  computed({
    get: () => momentsOf(state as Parameters<typeof momentsOf>[0])[edge],
    set: (value: string) => {
      const booking = state as Parameters<typeof momentsOf>[0]
      Object.assign(state, withMoment(booking, edge, value))
    },
  })
const start = momentField('start')
const end = momentField('end')

/** A flight that somebody sold keeps its seller beside its airline. */
const airlineOf = (form: FormState): string =>
  form.type === 'flight' ? (form.details as FlightDetails).airline || '' : ''
const hasSeller =
  airlineOf(state) !== '' &&
  state.provider !== '' &&
  airlineOf(state) !== state.provider
const airline = computed({
  get: () => airlineOf(state) || (hasSeller ? '' : state.provider),
  set: (value: string) => {
    if (!hasSeller) state.provider = value
    state.details = { ...(state.details as FlightDetails), airline: value }
  },
})

/** A place that is empty gets the value that the person sees. */
function filled(): FormState {
  const booking = state as Parameters<typeof momentsOf>[0]
  const form = { ...state, ...withEmptyMomentsFilled(booking) } as FormState
  return form.type === 'flight'
    ? {
        ...form,
        provider: form.provider || airline.value,
        details: { ...(form.details as FlightDetails), airline: airline.value },
      }
    : form
}

const statusOptions = computed<readonly BookingStatus[]>(
  () => props.statusOptions ?? ['pending', 'confirmed', 'cancelled'],
)

/** The words of the form. An empty field and a missing one say the same. */
const wordsOf = (form: FormState): string =>
  JSON.stringify(
    { ...form, linkedItemIds: [...form.linkedItemIds].sort() },
    (_key, value: unknown) =>
      value === '' || value === null ? undefined : value,
  )
const isChanged = computed(
  () => wordsOf(state) !== wordsOf(buildState()) || fields.hasTyped(),
)
defineExpose({ isChanged })

/** A fault shows only after a try to save, so an empty form blames nobody. */
const hasTried = ref(false)
const nameFault = computed(() =>
  hasTried.value && !state.name.trim() ? 'Give the booking a name.' : undefined,
)

/** The form shows these details in its two moments. */
const MOMENTS: ReadonlySet<string> = new Set([
  'departure_time',
  'arrival_time',
  'reservation_time',
])
const CLOCKS: ReadonlySet<string> = new Set(['check_in_time', 'check_out_time'])

/** The booking has a value that the short form does not show. */
function hasRareValue(): boolean {
  const { booking } = props
  if (!booking) return false
  if (booking.provider || booking.notes || booking.cost_amount != null)
    return true
  const empty = Object.entries(emptyDetails(booking.type))
  return Object.entries(booking.details).some(
    ([key, value]) =>
      value !== '' &&
      value != null &&
      !MOMENTS.has(key) &&
      !(CLOCKS.has(key) && !isOddTime(value)) &&
      !empty.some(
        ([field, nothing]) =>
          field === key && JSON.stringify(nothing) === JSON.stringify(value),
      ),
  )
}
const isMoreOpen = ref(hasRareValue())
const more = useTemplateRef<HTMLElement>('more')

/** A closed part hides its field, so it opens before the field takes the focus. */
async function showFaultInMore(): Promise<void> {
  const field = more.value?.querySelector<HTMLElement>('[aria-invalid="true"]')
  if (!field) return
  isMoreOpen.value = true
  await nextTick()
  field.focus()
}

async function handleSubmit(): Promise<void> {
  hasTried.value = true
  if (!fields.isUsable()) {
    await nextTick()
    return showFaultInMore()
  }
  if (nameFault.value) return document.getElementById('booking-name')?.focus()
  if (!props.tripId) return

  const form = filled()
  emit(
    'save',
    {
      id: props.booking?.id,
      trip_id: props.tripId,
      type: state.type,
      status: state.status,
      name: state.name.trim(),
      confirmation_code: state.confirmation_code || undefined,
      provider: form.provider || undefined,
      date_start: form.date_start || undefined,
      date_end: form.date_end || undefined,
      cost_amount: state.cost_amount ? Number(state.cost_amount) : undefined,
      cost_currency: toCurrencyCode(state.cost_currency) || undefined,
      notes: state.notes || undefined,
      details: form.details,
    },
    [...state.linkedItemIds],
  )
}
</script>

<template>
  <form @submit.prevent="handleSubmit">
    <PaperSheet class="paper-fields">
      <div class="booking-pair">
        <div class="paper-field">
          <label for="booking-kind">Kind of booking</label>
          <select id="booking-kind" v-model="state.type">
            <option v-for="type in BOOKING_TYPES" :key="type" :value="type">
              {{ bookingTypeText(type) }}
            </option>
          </select>
        </div>
        <div class="paper-field">
          <label for="booking-status">Status</label>
          <select id="booking-status" v-model="state.status">
            <option
              v-for="status in statusOptions"
              :key="status"
              :value="status"
            >
              {{ bookingStatusText(status) }}
            </option>
          </select>
        </div>
      </div>
      <PaperField
        id="booking-name"
        v-model="state.name"
        label="Name"
        :placeholder="`for example ${EXAMPLES[state.type]}`"
        :error="nameFault"
      />
      <PaperField v-model="state.confirmation_code" label="Booking code" />
      <div class="booking-stack">
        <BookingDateTime
          v-model="start"
          :label="labels[0]"
          :time-label="timeLabelOf(labels[0])"
        />
        <BookingDateTime
          v-if="labels[1]"
          v-model="end"
          :label="labels[1]"
          :time-label="timeLabelOf(labels[1])"
        />
      </div>

      <section class="booking-form__part">
        <h2>Stops with this booking</h2>
        <BookingLinkPicker
          v-model="state.linkedItemIds"
          :items="items"
          :days="days"
        />
      </section>

      <div ref="more">
        <PaperFold v-model:open="isMoreOpen" label="More">
          <div class="paper-fields booking-form__more">
            <PaperField
              v-if="state.type !== 'flight' || hasSeller"
              v-model="state.provider"
              :label="state.type === 'flight' ? 'Booked with' : 'Company'"
            />
            <div class="booking-pair">
              <PaperField
                label="Price"
                type="number"
                step="0.01"
                inputmode="decimal"
                :model-value="state.cost_amount"
                @update:model-value="state.cost_amount = String($event)"
              />
              <PaperField
                v-model="state.cost_currency"
                label="Currency"
                autocapitalize="characters"
              />
            </div>
            <FlightFields
              v-if="state.type === 'flight'"
              v-model:airline="airline"
              :model-value="state.details as FlightDetails"
              @update:model-value="state.details = $event"
            />
            <HotelFields
              v-else-if="state.type === 'hotel'"
              :model-value="state.details as HotelDetails"
              @update:model-value="state.details = $event"
            />
            <ActivityFields
              v-else-if="state.type === 'activity'"
              :model-value="state.details as ActivityDetails"
              @update:model-value="state.details = $event"
            />
            <RestaurantFields
              v-else-if="state.type === 'restaurant'"
              :model-value="state.details as RestaurantDetails"
              @update:model-value="state.details = $event"
            />
            <GenericFields
              v-else
              :model-value="state.details as GenericDetails"
              @update:model-value="state.details = $event"
            />
            <div class="paper-field">
              <label for="booking-notes">Notes</label>
              <textarea
                id="booking-notes"
                v-model="state.notes"
                class="tabiki-hand"
                rows="3"
              />
            </div>
          </div>
        </PaperFold>
      </div>

      <div class="paper-actions paper-actions--sticky">
        <PaperButton @click="emit('cancel')">Cancel</PaperButton>
        <PaperButton kind="primary" type="submit">
          {{ submitLabel ?? 'Save booking' }}
        </PaperButton>
      </div>
    </PaperSheet>
  </form>
</template>

<style scoped>
/* Two short fields share one row while each keeps room for its value. */
:deep(.booking-pair) {
  display: grid;
  grid-template-columns: repeat(
    auto-fit,
    minmax(calc(var(--paper-hit) * 3), 1fr)
  );
  align-items: end;
  gap: var(--paper-margin) var(--paper-gap);
}

:deep(.booking-pair--wide) {
  grid-template-columns: repeat(
    auto-fit,
    minmax(min(100%, calc(var(--paper-hit) * 5)), 1fr)
  );
}

:deep(.booking-pair :is(input, select)) {
  min-inline-size: 0;
}

:deep(.booking-stack) {
  display: grid;
  gap: var(--paper-margin);
}

.booking-form__more {
  padding-block-start: var(--paper-margin);
}

.booking-form__part {
  display: grid;
  gap: var(--paper-gap);
  margin-block-start: var(--paper-gap);
  border-block-start: var(--paper-fold);
  padding-block-start: var(--paper-gap);
}

.booking-form__part > h2 {
  font: var(--paper-text);
  font-weight: 700;
}
</style>
