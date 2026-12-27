<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { localDate, phoneTimeZone } from '@/shared/clock'
import {
  bookingsForFile,
  type BookingChoice,
  type TripChoice,
} from '@/domains/booking/services/bookings-for-file'
import {
  bookingTypeText,
  fileSizeText,
} from '@/domains/booking/services/booking-words'
import { BookingService } from '@/domains/booking/services/BookingService'
import { saveError } from '@/shared/db/storage-full'
import { incomingFile } from '@/shared/incoming-file'
import { dayWords } from '@/shared/date-words'
import { logger } from '@/shared/logger'
import {
  PaperButton,
  PaperMessage,
  PaperRow,
  PaperSheet,
  PaperTitle,
} from '@/shared/ui/paper'

const router = useRouter()
const db = inject(DB_KEY, null)
const file = computed(() => incomingFile.value)
const trips = ref<readonly TripChoice[]>()
const saving = ref(false)
const error = ref('')

onMounted(async () => {
  if (!db) return
  try {
    const today = localDate(new Date(), phoneTimeZone())
    trips.value = await bookingsForFile(db, today)
  } catch (reason) {
    logger.error('[incoming] the bookings did not load', reason)
    error.value = 'Tabiki could not open your bookings. Try again.'
  }
})
// A person who goes away does not want the file any more.
onBeforeUnmount(() => {
  incomingFile.value = undefined
})

async function give(trip: TripChoice, booking: BookingChoice): Promise<void> {
  if (!db || !file.value || saving.value) return
  saving.value = true
  error.value = ''
  try {
    await new BookingService(db).addAttachment({
      bookingId: booking.id,
      kind: file.value.type.startsWith('image/') ? 'photo' : 'document',
      file: file.value,
    })
    await router.replace({
      name: 'booking-detail',
      params: { slug: trip.id, bookingId: booking.id },
    })
  } catch (reason) {
    logger.error('[incoming] the booking did not get the file', reason)
    error.value = saveError(
      reason,
      'Tabiki could not save the file. Try again.',
    )
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <PaperSheet class="open-file">
    <template v-if="!file">
      <PaperTitle title="The file did not arrive" />
      <PaperMessage>
        Go back to the other app and open the file with Tabiki again.
      </PaperMessage>
    </template>
    <template v-else>
      <PaperTitle
        title="Which booking gets this file?"
        :detail="`${file.name}, ${fileSizeText(file.size)}`"
      />
      <PaperMessage v-if="trips && !trips.length" kind="empty">
        You have no booking yet. Make one first, then open the file again.
      </PaperMessage>
      <section v-for="trip in trips" :key="trip.id">
        <h2 class="open-file__trip">
          <bdi>{{ trip.name }}</bdi>
          <small v-if="trip.isOver">past trip</small>
        </h2>
        <ul>
          <li v-for="booking in trip.bookings" :key="booking.id">
            <PaperRow
              :label="bookingTypeText(booking.type)"
              :name="booking.name"
              :time="booking.dateStart ? dayWords(booking.dateStart) : ''"
              :disabled="saving"
              @click="give(trip, booking)"
            />
          </li>
        </ul>
      </section>
    </template>
    <PaperMessage v-if="error" kind="alert">{{ error }}</PaperMessage>
    <PaperButton :disabled="saving" @click="router.replace('/')">
      {{ file ? 'Do not keep this file' : 'Open your trips' }}
    </PaperButton>
  </PaperSheet>
</template>

<style scoped>
.open-file {
  row-gap: var(--paper-section);
  padding-block-end: var(--paper-section);
}

.open-file__trip {
  display: flex;
  gap: var(--paper-gap);
  align-items: baseline;
  font-weight: 700;
}
</style>
