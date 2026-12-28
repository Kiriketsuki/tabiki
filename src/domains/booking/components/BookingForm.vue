<script setup lang="ts">
import { PaperButton, PaperField, PaperSheet } from '@/shared/ui/paper'
import { computed, reactive, watch } from 'vue'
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
import FlightFields from './FlightFields.vue'
import HotelFields from './HotelFields.vue'
import ActivityFields from './ActivityFields.vue'
import RestaurantFields from './RestaurantFields.vue'
import GenericFields from './GenericFields.vue'
import BookingLinkPicker from './BookingLinkPicker.vue'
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

const DATE_FIELDS = [
  { key: 'date_start', label: 'Start' },
  { key: 'date_end', label: 'End' },
] as const

const state = reactive<FormState>(buildState())

/**
 * A field for a date and a time shows nothing for a date alone, so such a date
 * gets a date field. The answer is kept from the saved value, so that the field
 * does not change while the person types.
 */
const DATE_ALONE = /^\d{4}-\d{2}-\d{2}$/
const dateAlone = reactive({ date_start: false, date_end: false })

function addTime(key: 'date_start' | 'date_end'): void {
  state[key] = state[key] && `${state[key]}T00:00`
  dateAlone[key] = false
}

watch(
  () => [props.booking, props.linkedItemIds, props.defaultCurrency],
  () => {
    Object.assign(state, buildState())
    dateAlone.date_start = DATE_ALONE.test(state.date_start)
    dateAlone.date_end = DATE_ALONE.test(state.date_end)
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

const statusOptions = computed<readonly BookingStatus[]>(
  () => props.statusOptions ?? ['pending', 'confirmed', 'cancelled'],
)

const canSubmit = computed(
  () => state.name.trim().length > 0 && props.tripId.length > 0,
)

function handleSubmit(): void {
  if (!canSubmit.value) return

  emit(
    'save',
    {
      id: props.booking?.id,
      trip_id: props.tripId,
      type: state.type,
      status: state.status,
      name: state.name.trim(),
      confirmation_code: state.confirmation_code || undefined,
      provider: state.provider || undefined,
      date_start: state.date_start || undefined,
      date_end: state.date_end || undefined,
      cost_amount: state.cost_amount ? Number(state.cost_amount) : undefined,
      cost_currency: toCurrencyCode(state.cost_currency) || undefined,
      notes: state.notes || undefined,
      details: state.details,
    },
    [...state.linkedItemIds],
  )
}
</script>

<template>
  <form @submit.prevent="handleSubmit">
    <PaperSheet>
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
        v-model="state.name"
        label="Name"
        placeholder="for example Flight to Lisbon"
      />
      <PaperField v-model="state.provider" label="Company" />
      <PaperField v-model="state.confirmation_code" label="Booking code" />
      <div class="booking-pair booking-pair--wide">
        <div v-for="{ key, label } in DATE_FIELDS" :key="key">
          <!-- A new type needs a new field, or the browser drops the value. -->
          <PaperField
            :key="dateAlone[key] ? 'date' : 'time'"
            v-model="state[key]"
            :label="label"
            :type="dateAlone[key] ? 'date' : 'datetime-local'"
          />
          <PaperButton
            v-if="dateAlone[key]"
            kind="quiet"
            class="booking-form__add-time"
            :aria-label="`Add a time to ${label}`"
            @click="addTime(key)"
          >
            Add a time
          </PaperButton>
        </div>
      </div>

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

      <section class="booking-form__part">
        <h2>More about this booking</h2>
        <FlightFields
          v-if="state.type === 'flight'"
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
      </section>

      <section class="booking-form__part">
        <h2>Stops with this booking</h2>
        <BookingLinkPicker
          v-model="state.linkedItemIds"
          :items="items"
          :days="days"
        />
      </section>

      <div class="paper-field">
        <label for="booking-notes">Notes</label>
        <textarea
          id="booking-notes"
          v-model="state.notes"
          class="tabiki-hand"
          rows="3"
        />
      </div>

      <PaperButton kind="primary" type="submit" :disabled="!canSubmit">
        {{ submitLabel ?? 'Save booking' }}
      </PaperButton>
      <PaperButton @click="emit('cancel')">Cancel</PaperButton>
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
  gap: var(--paper-gap);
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
  gap: var(--paper-gap);
}

.booking-form__add-time {
  padding-inline: 0;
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
