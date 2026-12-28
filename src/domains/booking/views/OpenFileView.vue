<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue'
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
import {
  idOfFile,
  isLastFileSaved,
  noteSavedFile,
  removeWaitingFile,
  saveFault,
  savingFile,
  setSaveFault,
  setSavingFile,
  waitingFiles,
} from '@/shared/incoming-file'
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
const file = computed(() => waitingFiles.value[0])
const trips = ref<readonly TripChoice[]>()
const saving = computed(() => savingFile.value !== undefined)
const loadFault = ref('')
const error = computed(() => loadFault.value || saveFault.value)

onMounted(async () => {
  if (!db) return
  try {
    const today = localDate(new Date(), phoneTimeZone())
    trips.value = await bookingsForFile(db, today)
  } catch (reason) {
    logger.error('[incoming] the bookings did not load', reason)
    loadFault.value = 'Tabiki could not open your bookings. Try again.'
  }
})

async function save(given: File, bookingId: string): Promise<boolean> {
  if (!db) return false
  try {
    await new BookingService(db).addAttachment({
      id: idOfFile(given),
      bookingId,
      kind: given.type.startsWith('image/') ? 'photo' : 'document',
      file: given,
    })
    noteSavedFile(given)
    return true
  } catch (reason) {
    logger.error('[incoming] the booking did not get the file', reason)
    setSaveFault(
      saveError(reason, 'Tabiki could not save the file. Try again.'),
    )
    return false
  }
}

async function openBooking(slug: string, bookingId: string): Promise<void> {
  // A person who left this page during the save stays where they are.
  if (router.currentRoute.value.name !== 'open-file') return
  try {
    await router.replace({
      name: 'booking-detail',
      params: { slug, bookingId },
    })
  } catch (reason) {
    // The file is safe in its booking, and the page says so then.
    logger.error('[incoming] the booking did not open', reason)
  }
}

async function give(trip: TripChoice, booking: BookingChoice): Promise<void> {
  const given = file.value
  if (!given || saving.value) return
  setSavingFile(given)
  setSaveFault('')
  try {
    if (!(await save(given, booking.id))) return
    await openBooking(trip.id, booking.id)
    removeWaitingFile(given)
  } finally {
    setSavingFile(undefined)
  }
}

async function drop(): Promise<void> {
  const dropped = file.value
  await router.replace('/')
  if (dropped) removeWaitingFile(dropped)
}
</script>

<template>
  <PaperSheet class="open-file">
    <template v-if="!file">
      <PaperTitle
        :title="
          isLastFileSaved
            ? 'Your booking has the file'
            : 'The file did not arrive'
        "
      />
      <PaperMessage v-if="!isLastFileSaved">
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
              :time="booking.when"
              :disabled="saving"
              @click="give(trip, booking)"
            />
          </li>
        </ul>
      </section>
    </template>
    <PaperMessage v-if="error" kind="alert">{{ error }}</PaperMessage>
    <PaperButton :disabled="saving" @click="drop">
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
