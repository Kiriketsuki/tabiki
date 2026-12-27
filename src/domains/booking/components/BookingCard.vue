<script setup lang="ts">
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import BookingCode from './BookingCode.vue'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperTag, PaperTicket } from '@/shared/ui/paper'
import { computed } from 'vue'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import type { BudgetSummary } from '@/domains/budget/models/persisted'
import {
  bookingStatusText,
  bookingTypeText,
  countText,
} from '@/domains/booking/services/booking-words'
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
        ticketCount != null
          ? countText(ticketCount, 'ticket', 'tickets')
          : null,
        timeSlot ? `Entry at ${timeSlot}` : null,
      ].filter((value): value is string => Boolean(value))
    }
    case 'restaurant': {
      const partySize = detailNumber(details, 'party_size')
      return [
        partySize != null ? countText(partySize, 'person', 'people') : null,
      ].filter((value): value is string => Boolean(value))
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
    class="booking-stack"
    @click="emit('select', booking)"
  >
    <PaperTicket :code="booking.confirmation_code">
      <small>
        <FieldIcon :name="typeIcon[booking.type]" />
        {{ bookingTypeText(booking.type) }}
      </small>
      <PaperTag stamp>
        <FieldIcon :name="statusIcon[booking.status]" />
        {{ bookingStatusText(booking.status) }}
      </PaperTag>
      <h2>{{ booking.name }}</h2>
      <p v-if="summary">{{ summary }}</p>
      <p v-if="dateRangeLabel || detailBadges.length > 0">
        {{ [dateRangeLabel, ...detailBadges].filter(Boolean).join(' · ') }}
      </p>
      <template v-if="!booking.confirmation_code && readOnly">
        <small>Booking code</small>
        <BookingCode :booking="booking" />
      </template>
    </PaperTicket>

    <dl
      v-if="booking.provider || booking.date_start || booking.date_end"
      class="booking-facts"
    >
      <div v-if="booking.provider">
        <dt>Company</dt>
        <dd>{{ booking.provider }}</dd>
      </div>
      <div v-if="booking.date_start">
        <dt>Start</dt>
        <dd>{{ booking.date_start }}</dd>
      </div>
      <div v-if="booking.date_end">
        <dt>End</dt>
        <dd>{{ booking.date_end }}</dd>
      </div>
    </dl>

    <p class="booking-counts">
      <span>{{ countText(linkedItemCount ?? 0, 'stop', 'stops') }}</span>
      <span v-if="!readOnly">
        {{ countText(attachmentCount ?? 0, 'file', 'files') }}
      </span>
    </p>

    <BookingBudgetPill
      v-if="props.summary !== undefined"
      :booking="booking"
      :summary="props.summary ?? null"
    />
  </article>
</template>

<style scoped>
.booking-stack {
  display: grid;
  gap: var(--paper-gap);
}

h2 {
  font: var(--paper-title);
  /* The page colour of a heading does not show on a ticket at night. */
  color: inherit;
  overflow-wrap: anywhere;
}

.booking-counts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--paper-section);
  font: var(--paper-small);
  color: var(--paper-quiet);
}

.booking-facts {
  display: grid;
  grid-template-columns: repeat(
    auto-fit,
    minmax(calc(var(--paper-hit) * 3), 1fr)
  );
  gap: var(--paper-gap);
}

.booking-facts > div {
  min-inline-size: 0;
  border-block-end: var(--paper-line);
  border-color: var(--paper-rule);
  padding-block-end: var(--paper-unit);
  overflow-wrap: anywhere;
}

.booking-facts dt {
  font: var(--paper-small);
  color: var(--paper-quiet);
}
</style>
