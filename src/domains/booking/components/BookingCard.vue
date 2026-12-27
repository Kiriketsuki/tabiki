<script setup lang="ts">
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import BookingCode from './BookingCode.vue'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed } from 'vue'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import type { BudgetSummary } from '@/domains/budget/models/persisted'
import BookingBudgetPill from '@/domains/budget/components/BookingBudgetPill.vue'

const props = defineProps<{
  booking: PersistedBooking
  linkedItemCount?: number
  attachmentCount?: number
  summary?: BudgetSummary | null
}>()

const readOnly = useTripReadOnly()
const emit = defineEmits<{
  select: [booking: PersistedBooking]
}>()

const statusClass = computed(() => {
  switch (props.booking.status) {
    case 'confirmed':
      return 'bg-accent-success/10 text-accent-success'
    case 'cancelled':
      return 'bg-accent-danger/10 text-accent-danger'
    case 'pending':
    default:
      return 'bg-accent-primary/10 text-accent-primary'
  }
})

function formatShortDate(value: string): string {
  const parts = value.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!parts) return value

  const [, year, month, day] = parts
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))))
}

function detailText(details: Record<string, unknown>, key: string): string {
  const value = details[key]
  return typeof value === 'string' ? value : ''
}

function detailNumber(
  details: Record<string, unknown>,
  key: string,
): number | null {
  const value = details[key]
  return typeof value === 'number' ? value : null
}

const statusLabel = computed(
  () => props.booking.status[0].toUpperCase() + props.booking.status.slice(1),
)

const typeIcon = {
  flight: 'flight',
  hotel: 'stay',
  restaurant: 'meal',
  activity: 'activity',
  generic: 'booking',
}
const statusIcon = {
  pending: 'pending',
  confirmed: 'check',
  cancelled: 'close',
}
const typeLabel = computed(() => {
  switch (props.booking.type) {
    case 'flight':
      return 'Flight'
    case 'hotel':
      return 'Hotel'
    case 'activity':
      return 'Activity'
    case 'restaurant':
      return 'Restaurant'
    case 'generic':
    default:
      return 'Other'
  }
})

const dateRangeLabel = computed(() => {
  const start = props.booking.date_start
  const end = props.booking.date_end

  if (!start && !end) return ''
  if (start && end) {
    const formattedStart = formatShortDate(start)
    const formattedEnd = formatShortDate(end)
    return formattedStart === formattedEnd
      ? formattedStart
      : `${formattedStart} - ${formattedEnd}`
  }

  return formatShortDate(start ?? end ?? '')
})

const summary = computed(() => {
  const details = props.booking.details as unknown as Record<string, unknown>
  switch (props.booking.type) {
    case 'flight':
      return [
        detailText(details, 'airline'),
        detailText(details, 'flight_number'),
      ]
        .filter(Boolean)
        .join(' ')
    case 'hotel':
      return detailText(details, 'property_name')
    case 'activity':
      return detailText(details, 'venue')
    case 'restaurant':
      return detailText(details, 'restaurant_name')
    case 'generic':
    default:
      return props.booking.provider ?? ''
  }
})

const detailBadges = computed(() => {
  const details = props.booking.details as unknown as Record<string, unknown>

  switch (props.booking.type) {
    case 'activity': {
      const ticketCount = detailNumber(details, 'ticket_count')
      const timeSlot = detailText(details, 'time_slot')
      return [
        ticketCount != null ? `${ticketCount} tickets` : null,
        timeSlot ? `Slot ${timeSlot}` : null,
      ].filter((value): value is string => Boolean(value))
    }
    case 'restaurant': {
      const partySize = detailNumber(details, 'party_size')
      return [partySize != null ? `Party of ${partySize}` : null].filter(
        (value): value is string => Boolean(value),
      )
    }
    case 'hotel':
      return [detailText(details, 'room_type') || null].filter(
        (value): value is string => Boolean(value),
      )
    default:
      return []
  }
})
</script>

<template>
  <article
    :data-booking-id="booking.id"
    class="rounded-2xl border border-border bg-card p-4 shadow-sm"
    @click="emit('select', booking)"
  >
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p
          class="text-xs font-semibold uppercase tracking-[0.22em] text-ink-dim"
        >
          <FieldIcon :name="typeIcon[booking.type]" /> {{ typeLabel }}
        </p>
        <h3 class="text-lg font-semibold text-ink">
          {{ booking.name }}
        </h3>
        <p v-if="summary" class="mt-1 text-sm text-ink-dim">
          {{ summary }}
        </p>
      </div>

      <span
        class="rounded-full px-3 py-1 text-xs font-semibold capitalize"
        :class="statusClass"
      >
        <FieldIcon :name="statusIcon[booking.status]" /> {{ statusLabel }}
      </span>
    </div>

    <div
      v-if="dateRangeLabel || detailBadges.length > 0"
      class="mt-4 flex flex-wrap gap-2 text-xs text-ink-dim"
    >
      <span v-if="dateRangeLabel" class="rounded-full bg-bg px-3 py-1">
        {{ dateRangeLabel }}
      </span>
      <span
        v-for="badge in detailBadges"
        :key="badge"
        class="rounded-full bg-bg px-3 py-1"
      >
        {{ badge }}
      </span>
    </div>

    <dl class="mt-4 grid gap-3 text-sm text-ink-dim md:grid-cols-2">
      <div v-if="booking.provider">
        <dt class="font-medium text-ink">Provider</dt>
        <dd>{{ booking.provider }}</dd>
      </div>
      <div v-if="booking.confirmation_code || readOnly">
        <dt class="font-medium text-ink">Confirmation</dt>
        <dd><BookingCode :booking="booking" /></dd>
      </div>
      <div v-if="booking.date_start">
        <dt class="font-medium text-ink">Start</dt>
        <dd>{{ booking.date_start }}</dd>
      </div>
      <div v-if="booking.date_end">
        <dt class="font-medium text-ink">End</dt>
        <dd>{{ booking.date_end }}</dd>
      </div>
    </dl>

    <div class="mt-4 flex flex-wrap gap-2 text-xs text-ink-dim">
      <span class="rounded-full bg-bg px-3 py-1">
        {{ linkedItemCount ?? 0 }} linked items
      </span>
      <span v-if="!readOnly" class="rounded-full bg-bg px-3 py-1">
        {{ attachmentCount ?? 0 }} attachments
      </span>
    </div>

    <BookingBudgetPill
      v-if="props.summary !== undefined"
      :booking="booking"
      :summary="props.summary ?? null"
    />
  </article>
</template>
