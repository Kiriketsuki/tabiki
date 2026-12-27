<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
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

function defaultDetails(type: BookingType): FormState['details'] {
  switch (type) {
    case 'flight':
      return {
        airline: '',
        flight_number: '',
        departure_time: '',
        arrival_time: '',
      }
    case 'hotel':
      return {
        property_name: '',
      }
    case 'activity':
      return {
        venue: '',
      }
    case 'restaurant':
      return {
        restaurant_name: '',
        reservation_time: '',
        party_size: 1,
      }
    case 'generic':
    default:
      return {
        custom_fields: {},
      }
  }
}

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
      defaultDetails(booking?.type ?? 'generic'),
    linkedItemIds: [...(props.linkedItemIds ?? [])],
  }
}

const state = reactive<FormState>(buildState())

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
      state.details = defaultDetails(next)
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
  <form class="space-y-6" @submit.prevent="handleSubmit">
    <div class="grid gap-3 md:grid-cols-2">
      <label class="space-y-1">
        <span class="text-sm font-medium text-ink">Kind of booking</span>
        <select
          v-model="state.type"
          class="w-full rounded-xl border border-edge px-3 py-2 text-sm"
        >
          <option v-for="type in BOOKING_TYPES" :key="type" :value="type">
            {{ bookingTypeText(type) }}
          </option>
        </select>
      </label>

      <label class="space-y-1">
        <span class="text-sm font-medium text-ink">Status</span>
        <select
          v-model="state.status"
          class="w-full rounded-xl border border-edge px-3 py-2 text-sm"
        >
          <option v-for="status in statusOptions" :key="status" :value="status">
            {{ bookingStatusText(status) }}
          </option>
        </select>
      </label>

      <label class="space-y-1 md:col-span-2">
        <span class="text-sm font-medium text-ink">Name</span>
        <input
          v-model="state.name"
          class="w-full rounded-xl border border-edge px-3 py-2 text-sm"
          placeholder="for example Flight to Lisbon"
        />
      </label>

      <label class="space-y-1">
        <span class="text-sm font-medium text-ink">Company</span>
        <input
          v-model="state.provider"
          class="w-full rounded-xl border border-edge px-3 py-2 text-sm"
        />
      </label>

      <label class="space-y-1">
        <span class="text-sm font-medium text-ink">Booking code</span>
        <input
          v-model="state.confirmation_code"
          class="w-full rounded-xl border border-edge px-3 py-2 text-sm"
        />
      </label>

      <label class="space-y-1">
        <span class="text-sm font-medium text-ink">Start</span>
        <input
          v-model="state.date_start"
          type="datetime-local"
          class="w-full rounded-xl border border-edge px-3 py-2 text-sm"
        />
      </label>

      <label class="space-y-1">
        <span class="text-sm font-medium text-ink">End</span>
        <input
          v-model="state.date_end"
          type="datetime-local"
          class="w-full rounded-xl border border-edge px-3 py-2 text-sm"
        />
      </label>

      <label class="space-y-1">
        <span class="text-sm font-medium text-ink">Price</span>
        <input
          v-model="state.cost_amount"
          type="number"
          step="0.01"
          class="w-full rounded-xl border border-edge px-3 py-2 text-sm"
        />
      </label>

      <label class="space-y-1">
        <span class="text-sm font-medium text-ink">Currency</span>
        <input
          v-model="state.cost_currency"
          autocapitalize="characters"
          class="w-full rounded-xl border border-edge px-3 py-2 text-sm"
        />
      </label>
    </div>

    <div class="space-y-3">
      <h2
        class="text-sm font-semibold uppercase tracking-[0.18em] text-ink-dim"
      >
        More about this booking
      </h2>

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
    </div>

    <div class="space-y-3">
      <h2
        class="text-sm font-semibold uppercase tracking-[0.18em] text-ink-dim"
      >
        Stops with this booking
      </h2>
      <BookingLinkPicker
        v-model="state.linkedItemIds"
        :items="items"
        :days="days"
      />
    </div>

    <label class="space-y-1">
      <span class="text-sm font-medium text-ink">Notes</span>
      <textarea
        v-model="state.notes"
        rows="3"
        class="w-full rounded-xl border border-edge px-3 py-2 text-sm"
      />
    </label>

    <div class="flex flex-wrap justify-end gap-3">
      <button
        type="button"
        class="rounded-xl border border-edge px-4 py-2 text-sm font-medium text-ink"
        @click="emit('cancel')"
      >
        <FieldIcon name="close" /> Cancel
      </button>
      <button
        type="submit"
        class="rounded-xl bg-accent-primary px-4 py-2 text-sm font-medium text-on-accent disabled:cursor-not-allowed disabled:opacity-60"
        :disabled="!canSubmit"
      >
        {{ submitLabel ?? 'Save booking' }}
      </button>
    </div>
  </form>
</template>
