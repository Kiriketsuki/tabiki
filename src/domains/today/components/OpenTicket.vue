<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import type { PersistedBookingAttachment } from '@/domains/booking/models/persisted'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import type { TicketRequest } from '../open-ticket'

/** One ticket opens at once. Several lead to the booking, which names each file. */
defineProps<{
  tickets: readonly PersistedBookingAttachment[]
  bookingPage: RouteLocationRaw
}>()
const emit = defineEmits<{ openTicket: [request: TicketRequest] }>()
</script>

<template>
  <button
    v-if="tickets.length === 1"
    type="button"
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
  <RouterLink v-else-if="tickets.length > 1" :to="bookingPage">
    <FieldIcon name="booking" />
    Open the tickets ({{ tickets.length }})
  </RouterLink>
</template>
