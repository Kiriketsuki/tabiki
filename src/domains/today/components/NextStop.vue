<script setup lang="ts">
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperTag } from '@/shared/ui/paper'
import type { LeaveTime } from '../leave-time'
import type { TicketRequest } from '../open-ticket'
import type { StopCard } from '../today-screen'
import BookingLine from './BookingLine.vue'
import MapsButton from './MapsButton.vue'
import StopActions from './StopActions.vue'
import type { StopAction } from './StopActions.vue'

const readOnly = useTripReadOnly()
defineProps<{
  label?: string
  stop: StopCard
  leave?: LeaveTime
  slug: string
  /** Missing on a day without notes. */
  notesTitle?: string
  busy: boolean
  /** On a day with no plan, the first need is a stop for today. */
  offersToAdd: boolean
}>()
const emit = defineEmits<{
  openTicket: [request: TicketRequest]
  openNotes: []
  add: []
  act: [action: StopAction]
}>()
</script>

<template>
  <section class="today-next" aria-labelledby="today-next-name">
    <div class="today-next__head">
      <p class="today-next__label">{{ label }}</p>
      <PaperTag v-if="stop.booking?.code" stamp>Booked</PaperTag>
    </div>
    <p class="today-next__when">
      <template v-if="stop.start">
        <span class="today-next__clock">{{ stop.start }}</span>
        <span v-if="stop.end">to {{ stop.end }}</span>
      </template>
      <span v-else class="today-next__any">Any time</span>
    </p>
    <h2 id="today-next-name" class="today-next__name">
      <bdi>{{ stop.name }}</bdi>
    </h2>
    <p v-if="stop.place.text" class="today-place">
      <bdi>{{ stop.place.text }}</bdi>
    </p>
    <p v-else-if="!stop.place.saved" class="today-place">No place saved.</p>
    <p v-if="stop.flight" class="today-flight">
      <bdi>{{ stop.flight }}</bdi>
    </p>
    <BookingLine
      v-if="stop.booking"
      :booking="stop.booking"
      :stop-id="stop.id"
      :slug="slug"
      @open-ticket="emit('openTicket', $event)"
    />

    <p v-if="leave" class="today-leave">
      About {{ leave.minutes }} min on foot from <bdi>{{ leave.from }}</bdi
      >.
      <strong v-if="leave.leaveBy">Leave by {{ leave.leaveBy }}.</strong>
    </p>

    <div class="today-actions">
      <MapsButton :stop="stop" />
      <RouterLink
        v-if="!stop.hasItem"
        class="today-button today-button--wide"
        :to="{
          name: 'booking-detail',
          params: { slug, bookingId: stop.id },
        }"
      >
        Open the booking
      </RouterLink>
      <button
        v-if="offersToAdd"
        type="button"
        class="today-button today-button--wide"
        aria-haspopup="dialog"
        @click="emit('add')"
      >
        <FieldIcon name="add" />
        Add a stop today
      </button>
      <StopActions
        v-else-if="stop.hasItem"
        :stop="stop"
        :busy="busy"
        @act="emit('act', $event)"
      />
      <button
        v-if="notesTitle"
        type="button"
        class="today-button"
        aria-haspopup="dialog"
        :aria-label="notesTitle"
        @click="emit('openNotes')"
      >
        Notes
      </button>
    </div>
    <small
      v-if="!readOnly && stop.booking && stop.hasItem && stop.start"
      class="today-hint"
    >
      Later and Skip change your plan. Your booking stays.
    </small>
  </section>
</template>
