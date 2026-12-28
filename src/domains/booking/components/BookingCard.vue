<script setup lang="ts">
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import BookingCode from './BookingCode.vue'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton, PaperTag, PaperTicket } from '@/shared/ui/paper'
import { computed, onUnmounted, ref } from 'vue'
import { logger } from '@/shared/logger'
import { ticketWords } from '@/domains/booking/services/ticket-words'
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

const words = computed(() => ticketWords(props.booking))

const COPIED_MS = 2000
const copied = ref<boolean | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => clearTimeout(timer))

async function copy(code: string): Promise<void> {
  clearTimeout(timer)
  try {
    await navigator.clipboard.writeText(code)
    copied.value = true
    timer = setTimeout(() => (copied.value = null), COPIED_MS)
  } catch (error) {
    logger.error('[booking] the code was not copied', error)
    copied.value = false
  }
}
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
        {{
          [bookingTypeText(booking.type), words.company]
            .filter(Boolean)
            .join(' · ')
        }}
      </small>
      <PaperTag stamp>
        <FieldIcon :name="statusIcon[booking.status]" />
        {{ bookingStatusText(booking.status) }}
      </PaperTag>
      <p v-if="words.main" class="booking-main">{{ words.main }}</p>
      <dl v-if="words.times.length > 0" class="booking-times">
        <template v-for="[label, value] in words.times" :key="label">
          <dt>{{ label }}</dt>
          <dd>{{ value }}</dd>
        </template>
      </dl>
      <template v-if="!booking.confirmation_code && readOnly">
        <small>Booking code</small>
        <BookingCode :booking="booking" />
      </template>
      <template #copy="{ code }">
        <PaperButton
          :aria-label="`Copy the code ${code}`"
          @click.stop="copy(code ?? '')"
        >
          {{ copied ? 'Copied' : 'Copy' }}
        </PaperButton>
      </template>
      <template #feedback>
        <small role="status">
          {{
            copied === false
              ? 'Copy failed. Hold the code to select it.'
              : copied
                ? 'Code copied.'
                : ''
          }}
        </small>
      </template>
    </PaperTicket>

    <dl v-if="words.otherCompany" class="booking-facts">
      <div>
        <dt>Company</dt>
        <dd>{{ words.otherCompany }}</dd>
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

.booking-main {
  font: var(--paper-title);
  overflow-wrap: anywhere;
}

.booking-times {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--paper-unit) var(--paper-gap);
  align-items: baseline;
}

.booking-times dt {
  font: var(--paper-small);
}

.booking-times dd {
  font-weight: 700;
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
