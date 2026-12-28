<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onUnmounted,
  ref,
  shallowRef,
} from 'vue'
import {
  bookingStatusText,
  bookingTypeText,
} from '@/domains/booking/services/booking-words'
import { ticketsAmong } from '@/domains/booking/services/ticket-files'
import { ticketWords } from '@/domains/booking/services/ticket-words'
import BookingCode from '@/domains/booking/components/BookingCode.vue'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import { useBookingStore } from '@/domains/booking/stores/booking-store'
import MapsLink from '@/domains/today/components/MapsLink.vue'
import OpenTicket from '@/domains/today/components/OpenTicket.vue'
import type { TicketRequest } from '@/domains/today/open-ticket'
import { durationText } from '@/domains/today/today-text'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { dayWords, timeWords } from '@/shared/date-words'
import { logger } from '@/shared/logger'
import { noteLines } from '@/shared/note-lines'
import { stopPriceWords } from '@/shared/stop-cost'
import { stopSign } from '@/shared/stop-sign'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import {
  PaperButton,
  PaperFold,
  PaperNote,
  PaperTag,
  PaperTicket,
} from '@/shared/ui/paper'
import type { PersistedItem } from '../models/persisted'

const props = defineProps<{
  item: PersistedItem
  day?: PersistedDay
  linked: readonly PersistedBooking[]
  available: readonly PersistedBooking[]
}>()
const emit = defineEmits<{ close: []; toggle: [booking: PersistedBooking] }>()

const readOnly = useTripReadOnly()
const context = useTripContextStore()
const bookingStore = useBookingStore()
const notes = computed(() => noteLines(props.item.notes).text ?? '')

const dayLine = computed(() =>
  props.day
    ? [`Day ${props.day.day_number}`, dayWords(props.day.date)]
        .filter(Boolean)
        .join(' · ')
    : '',
)

/** "Back to the plan" on that page leads to this stop. */
const bookingPage = (bookingId: string) => ({
  name: 'booking-detail',
  params: { slug: context.trip?.slug, bookingId },
  query: { from: 'plan', stop: props.item.id },
})

const tickets = computed(() =>
  props.linked.map((booking) => {
    const words = ticketWords(booking)
    // The name of the stop often holds the flight or the hotel already.
    const isKnown = props.item.name.includes(words.main)
    return {
      booking,
      ...words,
      main: isKnown ? '' : words.main,
      files: ticketsAmong(bookingStore.getAttachments(booking.id)),
    }
  }),
)

const kind = computed(() =>
  [...new Set([props.item.type, props.item.category?.trim()])]
    .filter(Boolean)
    .join(', '),
)

const TicketDialog = defineAsyncComponent(
  () => import('@/domains/today/components/TicketDialog.vue'),
)
const shownTicket = shallowRef<TicketRequest>()
async function closeTicket(): Promise<void> {
  const opener = shownTicket.value?.opener
  shownTicket.value = undefined
  // This window takes no focus until the ticket is gone.
  await nextTick()
  opener?.focus({ preventScroll: true })
}

const COPIED_MS = 2000
const copied = ref<{ id: string; text: string } | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => clearTimeout(timer))

async function copy(id: string, code: string): Promise<void> {
  clearTimeout(timer)
  try {
    await navigator.clipboard.writeText(code)
    copied.value = { id, text: 'Copied' }
    timer = setTimeout(() => (copied.value = null), COPIED_MS)
  } catch (error) {
    logger.error('[stop] the code was not copied', error)
    copied.value = { id, text: 'Tabiki could not copy the code.' }
  }
}
</script>

<template>
  <header class="leaf__head">
    <small>{{ dayLine }}</small>
    <PaperButton
      kind="quiet"
      class="paper-edge"
      aria-label="Close"
      @click="emit('close')"
    >
      <FieldIcon name="close" />
    </PaperButton>
  </header>

  <div class="paper-body leaf__body">
    <section class="leaf__first">
      <h2 class="leaf__name">
        <bdi dir="auto">{{ item.name }}</bdi>
      </h2>
      <p v-if="item.time_start || item.time_end" class="leaf__time">
        <strong>{{ item.time_start || timeWords('', item.time_end) }}</strong>
        <span v-if="item.time_start && item.time_end"
          >to {{ item.time_end }}</span
        >
        <small v-if="item.duration">{{ durationText(item.duration) }}</small>
      </p>
      <p v-if="item.location?.name">
        <span class="leaf__label">Place:</span> {{ item.location.name }}
      </p>
      <p v-if="item.location?.address">
        <span class="leaf__label">Address:</span> {{ item.location.address }}
      </p>
      <MapsLink
        class="paper-button leaf__maps"
        data-kind="primary"
        :place="item.location"
        :stop-name="item.name"
      />
    </section>

    <section class="leaf__bookings">
      <h3 class="leaf__heading"><FieldIcon name="booking" /> Bookings</h3>
      <div
        v-for="{ booking, company, main, times, files } in tickets"
        :key="booking.id"
      >
        <PaperTicket :code="booking.confirmation_code">
          <!-- A cancelled booking gets no stamp. The word still tells its state. -->
          <span class="leaf__ticket">
            <small>{{
              [bookingTypeText(booking.type), company]
                .filter(Boolean)
                .join(' · ')
            }}</small>
            <PaperTag :stamp="booking.status === 'confirmed'">
              {{ bookingStatusText(booking.status) }}
            </PaperTag>
          </span>
          <strong>{{ booking.name }}</strong>
          <strong v-if="main" class="leaf__main">{{ main }}</strong>
          <span v-for="[label, value] in times" :key="label">
            <small>{{ label }}</small> {{ value }}
          </span>
          <BookingCode
            v-if="readOnly && !booking.confirmation_code"
            :booking="booking"
          />
          <template #copy="{ code }">
            <PaperButton
              kind="quiet"
              :aria-label="`Copy the code ${code}`"
              @click="copy(booking.id, code)"
            >
              Copy
            </PaperButton>
          </template>
          <template #feedback>
            <small role="status">{{
              copied?.id === booking.id ? copied.text : ''
            }}</small>
          </template>
          <template v-if="files.length > 0" #file>
            <OpenTicket
              class="paper-button leaf__file"
              :tickets="files"
              :booking-page="bookingPage(booking.id)"
              @open-ticket="shownTicket = $event"
            />
          </template>
        </PaperTicket>
        <PaperButton
          v-if="!readOnly"
          class="leaf__link"
          @click="emit('toggle', booking)"
        >
          Remove
        </PaperButton>
      </div>
      <template v-if="linked.length === 0">
        <template v-if="item.booked && !readOnly">
          <p>Booked. No code or ticket saved.</p>
          <RouterLink class="leaf__add-code" :to="bookingPage('new')">
            Add the code or the ticket
          </RouterLink>
        </template>
        <p v-else-if="item.booked">Booked.</p>
        <p v-else class="leaf__quiet">
          <FieldIcon name="empty" /> No bookings yet.
        </p>
      </template>
      <PaperFold
        v-if="!readOnly && available.length > 0"
        class="leaf__other"
        label="Other bookings"
      >
        <p class="leaf__quiet">Add the bookings that belong to this stop.</p>
        <ul>
          <li v-for="booking in available" :key="booking.id">
            <span>
              <strong>{{ booking.name }}</strong>
              <small>
                {{ bookingTypeText(booking.type) }} ·
                {{ bookingStatusText(booking.status) }}
              </small>
            </span>
            <PaperButton @click="emit('toggle', booking)">Add</PaperButton>
          </li>
        </ul>
      </PaperFold>
    </section>

    <section v-if="notes.trim()" aria-label="Notes">
      <PaperNote :text="notes" />
    </section>

    <section class="leaf__facts">
      <p>
        <FieldIcon :name="stopSign(item)" />
        <span class="leaf__kind">{{ kind }}</span>
      </p>
      <p v-if="item.cost?.amount">
        <span class="leaf__label">Price:</span>
        <span>{{ stopPriceWords(item.cost) }}</span>
      </p>
    </section>
  </div>

  <!-- Inside the window of the stop, so Escape closes only the ticket. -->
  <TicketDialog
    v-if="shownTicket"
    :ticket="shownTicket.ticket"
    @close="closeTicket"
  />
</template>

<style scoped>
.leaf__head {
  border-block-end: var(--paper-line);
}

.leaf__first,
.leaf__bookings {
  display: grid;
  gap: var(--paper-gap);
}

.leaf__name {
  color: inherit;
  font: var(--paper-title);
  text-wrap: balance;
}

.leaf__time {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 var(--paper-gap);
}

.leaf__time > strong {
  font: var(--paper-title);
}

.leaf__first :deep(.leaf__maps) {
  font-weight: 700;
  text-decoration: none;
}

.leaf__file {
  text-decoration: none;
}

.leaf__heading {
  color: inherit;
  font: var(--paper-text);
  font-weight: 700;
}

.leaf__ticket {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0 var(--paper-gap);
  justify-self: stretch;
}

.leaf__main {
  font: var(--paper-title);
}

.leaf__add-code {
  display: flex;
  align-items: center;
  min-height: var(--paper-hit);
  color: inherit;
  text-decoration: underline;
}

.leaf__link {
  margin-block-start: var(--paper-gap);
}

.leaf__first .leaf__label {
  margin-inline-end: var(--paper-unit);
}

.leaf__label,
.leaf__quiet {
  color: var(--paper-quiet);
}

.leaf__facts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--paper-gap) var(--paper-section);
}

.leaf__facts > p {
  display: flex;
  align-items: center;
  gap: var(--paper-unit);
}

.leaf__kind::first-letter {
  text-transform: uppercase;
}

.leaf__other ul {
  padding: 0;
  list-style: none;
}

.leaf__other li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--paper-gap);
  padding-block: var(--paper-unit);
  border-block-end: var(--paper-line);
}

.leaf__other li small {
  display: block;
}
</style>
