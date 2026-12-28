<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { logger } from '@/shared/logger'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { usePlannerName } from '@/domains/sharing/planner-name'
import type { StopBooking } from '../stop-details'
import type { TicketRequest } from '../open-ticket'

const props = defineProps<{
  booking: StopBooking
  stopId: string
  slug: string
}>()

/** The page keeps the open ticket, because this line goes away with its stop. */
const emit = defineEmits<{ openTicket: [request: TicketRequest] }>()

const readOnly = useTripReadOnly()
const plannerName = usePlannerName()

const tickets = computed(() => props.booking.tickets ?? [])

const COPIED_MS = 2000
const result = ref<'copied' | 'failed' | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => clearTimeout(timer))

async function copy(code: string): Promise<void> {
  clearTimeout(timer)
  try {
    await navigator.clipboard.writeText(code)
    result.value = 'copied'
    timer = setTimeout(() => (result.value = null), COPIED_MS)
  } catch (error) {
    logger.error('[today] the code was not copied', error)
    result.value = 'failed'
  }
}

/** What stays with the planner. The shared copy holds only these two signs. */
const plannerHas = computed(() => {
  if (!readOnly.value) return ''
  const { booking } = props.booking
  return [
    booking?.['has_code'] === true && 'the code',
    booking?.['has_ticket'] === true && 'the ticket',
  ]
    .filter(Boolean)
    .join(' and ')
})

/** Without a booking in the app, the page makes one for this stop. */
const bookingPage = () => ({
  name: 'booking-detail',
  params: { slug: props.slug, bookingId: props.booking.booking?.id ?? 'new' },
  query: {
    from: 'today',
    ...(!props.booking.booking && { stop: props.stopId }),
  },
})
</script>

<template>
  <div class="today-booking">
    <template v-if="booking.code">
      <span class="today-booking__code">{{ booking.code }}</span>
      <button
        type="button"
        class="today-link today-booking__copy"
        :aria-label="`Copy the code ${booking.code}`"
        @click="copy(booking.code)"
      >
        {{ result === 'copied' ? 'Copied' : 'Copy' }}
      </button>
    </template>
    <button
      v-if="tickets.length === 1"
      type="button"
      class="today-button today-booking__ticket"
      aria-haspopup="dialog"
      @click="
        emit('openTicket', {
          ticket: tickets[0],
          opener: $event.currentTarget as HTMLElement,
        })
      "
    >
      <FieldIcon name="booking" />
      Open the ticket
    </button>
    <RouterLink
      v-else-if="tickets.length > 1"
      class="today-button today-booking__ticket"
      :to="bookingPage()"
    >
      <FieldIcon name="booking" />
      Open the tickets ({{ tickets.length }})
    </RouterLink>
    <!-- A viewer cannot add a code, so there is nothing to open. -->
    <span v-if="!booking.code && readOnly">
      Booked.
      <template v-if="plannerHas">
        <bdi>{{ plannerName || 'Your planner' }}</bdi> has {{ plannerHas }}.
      </template>
    </span>
    <!-- The button for several tickets leads to the same page. -->
    <RouterLink
      v-else-if="!booking.code && tickets.length < 2"
      class="today-link today-booking__add"
      :to="bookingPage()"
    >
      <FieldIcon name="booking" />
      {{
        tickets.length > 0
          ? 'See the booking'
          : booking.hasFile
            ? 'Booked. Open the file.'
            : 'Booked. Add the code or the ticket.'
      }}
    </RouterLink>
    <RouterLink
      v-if="booking.more > 0"
      class="today-link"
      :to="{
        name: 'trip-detail',
        params: { slug },
        query: { sheet: 'bookings' },
      }"
    >
      and {{ booking.more }} more
    </RouterLink>
    <span v-if="booking.code && plannerHas" class="today-booking__planner">
      <bdi>{{ plannerName || 'Your planner' }}</bdi> has {{ plannerHas }}.
    </span>
    <span class="today-booking__status" role="status">
      {{
        result === 'failed'
          ? 'Copy failed. Hold the code to select it.'
          : result === 'copied'
            ? 'Code copied.'
            : ''
      }}
    </span>
  </div>
</template>
