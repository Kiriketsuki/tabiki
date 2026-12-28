<script setup lang="ts">
import {
  defineAsyncComponent,
  nextTick,
  onUnmounted,
  ref,
  useTemplateRef,
} from 'vue'
import { logger } from '@/shared/logger'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import type { StopBooking } from '../stop-details'

const props = defineProps<{
  booking: StopBooking
  stopId: string
  slug: string
}>()

const readOnly = useTripReadOnly()

const TicketDialog = defineAsyncComponent(() => import('./TicketDialog.vue'))
const showsTicket = ref(false)
const ticketButton = useTemplateRef<HTMLButtonElement>('ticketButton')

/** The page behind the ticket takes no focus until the ticket is gone. */
async function closeTicket(): Promise<void> {
  showsTicket.value = false
  await nextTick()
  ticketButton.value?.focus({ preventScroll: true })
}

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
    <span v-if="booking.code" class="today-booking__code">
      {{ booking.code }}
    </span>
    <button
      v-if="booking.ticket"
      ref="ticketButton"
      type="button"
      class="today-button today-booking__ticket"
      aria-haspopup="dialog"
      @click="showsTicket = true"
    >
      <FieldIcon name="booking" />
      Open the ticket
    </button>
    <template v-if="booking.code">
      <button
        type="button"
        class="today-link"
        :aria-label="`Copy the code ${booking.code}`"
        @click="copy(booking.code)"
      >
        {{ result === 'copied' ? 'Copied' : 'Copy' }}
      </button>
    </template>
    <!-- A viewer cannot add a code, so there is nothing to open. -->
    <span v-else-if="readOnly">
      {{
        booking.booking?.['has_code'] === true
          ? 'Booked. Your planner has the code.'
          : 'Booked.'
      }}
    </span>
    <RouterLink
      v-else
      class="today-link today-booking__add"
      :to="bookingPage()"
    >
      <FieldIcon name="booking" />
      {{
        booking.ticket
          ? 'Booked. Add the code.'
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
    <span class="today-booking__status" role="status">
      {{
        result === 'failed'
          ? 'Copy failed. Hold the code to select it.'
          : result === 'copied'
            ? 'Code copied.'
            : ''
      }}
    </span>
    <TicketDialog
      v-if="showsTicket && booking.ticket"
      :ticket="booking.ticket"
      @close="closeTicket"
    />
  </div>
</template>
