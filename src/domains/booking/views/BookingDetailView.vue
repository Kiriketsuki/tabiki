<script setup lang="ts">
import {
  PaperButton,
  PaperMessage,
  PaperMissing,
  PaperSheet,
  PaperTitle,
} from '@/shared/ui/paper'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import LeaveQuestion from '@/shared/ui/LeaveQuestion.vue'
import SafeQuestion from '@/shared/ui/SafeQuestion.vue'
import { useSafeQuestion } from '@/shared/ui/use-safe-question'
import { useLeaveQuestion } from '@/shared/use-leave-question'
import { computed, inject, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { provideTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import TripMissing from '@/domains/trip/components/TripMissing.vue'
import { TRIP_NOT_FOUND } from '@/domains/trip/missing-trip'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useFollowedChanges } from '@/domains/sharing/followed-changes'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { useBookingStore } from '@/domains/booking/stores/booking-store'
import BookingFacts from '@/domains/booking/components/BookingFacts.vue'
import BookingCard from '@/domains/booking/components/BookingCard.vue'
import BookingForm from '@/domains/booking/components/BookingForm.vue'
import BookingCodeCard from '@/domains/booking/components/BookingCodeCard.vue'
import BookingFiles from '@/domains/booking/components/BookingFiles.vue'
import BookingStops from '@/domains/booking/components/BookingStops.vue'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { bookingForStop } from '@/domains/booking/services/booking-for-stop'
import { realStop } from '@/domains/today/real-stop'
import type { BookingWriteInput } from '@/domains/booking/services/BookingService'

const route = useRoute()
const router = useRouter()
const context = useTripContextStore()
const readOnly = computed(() => context.readOnly)
provideTripReadOnly(readOnly)
const bookingStore = useBookingStore()
const db = inject(DB_KEY)

const editing = ref(false)
const form = useTemplateRef<InstanceType<typeof BookingForm>>('form')
const { asksToLeave, tryClose, stay, leave } = useLeaveQuestion({
  // After a save, the form can still be on the page for a moment.
  isChanged: () => editing.value && form.value?.isChanged === true,
  isSaving: () => bookingStore.loading,
  close: closeForm,
})

const slug = computed(() =>
  Array.isArray(route.params.slug) ? route.params.slug[0] : route.params.slug,
)

const bookingId = computed(() =>
  Array.isArray(route.params.bookingId)
    ? route.params.bookingId[0]
    : route.params.bookingId,
)

function getTripRepo() {
  if (!db) {
    throw new Error('Database not available')
  }
  return new TripRepository(db)
}

async function loadTrip(): Promise<void> {
  if (!db) {
    await context.loadTrip(slug.value, () =>
      Promise.reject(new Error('Database not available')),
    )
    return
  }

  const repo = getTripRepo()
  await context.loadTrip(slug.value, (s) => repo.findWithEverything(s))
}

onMounted(async () => {
  await loadTrip()
  editing.value = isNewForm()
})

watch(() => route.params.slug, loadTrip)
useFollowedChanges((tripId, change) => {
  if (tripId === slug.value && change === 'updated') {
    void context.refresh((s) => getTripRepo().findWithEverything(s))
  } else if (tripId === slug.value) {
    context.clear()
    void loadTrip()
  }
})
watch(
  () => route.params.bookingId,
  () => {
    isDeleted.value = false
    editing.value = isNewForm()
  },
)

/** A tap on the booking line of the Today screen leads here. */
const fromToday = computed(() => route.query.from === 'today')
/** The window of a stop on the trip page leads here too. */
const stopId = computed(() =>
  typeof route.query.stop === 'string' ? route.query.stop : null,
)
const backToStop = computed(() =>
  route.query.from === 'plan' ? stopId.value : null,
)
/** A person who comes for the code of a stop gets its field first. */
const cameForCode = computed(() => fromToday.value || backToStop.value !== null)

/** The booking that the address names, or the one of the stop that led here. */
const currentBooking = computed<PersistedBooking | null>(() => {
  const { bookings } = bookingStore
  if (bookingId.value !== 'new') {
    return bookings.find(({ id }) => id === bookingId.value) ?? null
  }
  if (!stopId.value) return null
  const links = context.bookingLinksByItemId.get(stopId.value) ?? []
  const ids = new Set(links.map((link) => link.booking_id))
  return (
    bookings.find(({ id, status }) => ids.has(id) && status !== 'cancelled') ??
    null
  )
})

/** A stop with the mark "booked", and no booking in the app yet. */
const stopToBook = computed(() =>
  !readOnly.value &&
  stopId.value &&
  bookingId.value === 'new' &&
  !currentBooking.value
    ? context.items.find((item) => item.id === stopId.value)
    : undefined,
)

const isNewForm = () =>
  !readOnly.value &&
  bookingId.value === 'new' &&
  !currentBooking.value &&
  !stopToBook.value

/** After a delete, this page still stands for a moment. It is no wrong address then. */
const isDeleted = ref(false)
const isMissing = computed(
  () =>
    !context.loading &&
    !context.error &&
    !isDeleted.value &&
    !editing.value &&
    !isNewForm() &&
    !currentBooking.value &&
    !stopToBook.value,
)

const currentBookingId = computed(() => currentBooking.value?.id ?? '')

const linkedItems = computed<readonly PersistedItem[]>(() => {
  if (!currentBooking.value) return []
  const linkedIds = new Set(
    bookingStore.getLinkedItemIds(currentBooking.value.id),
  )
  return context.items.filter((item) => linkedIds.has(item.id))
})

const linkedItemIds = computed<readonly string[]>(() =>
  bookingStore.getLinkedItemIds(currentBooking.value?.id ?? ''),
)

/**
 * Makes the booking of the stop with the first code or file of the person. The
 * address stays, because a new one builds the page again and loses a typed code.
 */
async function ensureBooking(code?: string): Promise<string> {
  if (currentBooking.value) return currentBooking.value.id
  const stop = stopToBook.value
  if (!stop || !context.trip) throw new Error('There is no stop to book')
  // During a test day, the screen shows pretended times.
  const real = db ? await realStop(db, context.trip.id, stop) : stop
  const day = context.days.find((candidate) => candidate.id === real.day_id)
  const created = await bookingStore.createBooking(
    {
      ...bookingForStop(context.trip.id, real, day),
      confirmation_code: code,
    },
    [stop.id],
  )
  return created.id
}

async function saveCode(code: string): Promise<void> {
  if (!currentBooking.value) {
    await ensureBooking(code)
    return
  }
  await bookingStore.updateBooking({
    ...currentBooking.value,
    confirmation_code: code,
  })
}

/** Without a booking, this page has nothing to show. */
async function closeForm(): Promise<void> {
  if (!currentBooking.value) {
    await router.replace({
      name: 'trip-detail',
      params: { slug: slug.value },
      query: { sheet: 'bookings' },
    })
  }
  editing.value = false
}

// The store records write errors. Keep the editor mounted for another attempt.
async function write(action: Promise<unknown>) {
  try {
    await action
  } catch (error) {
    if (!bookingStore.error) throw error
  }
}

async function handleSave(
  payload: BookingWriteInput,
  linkedIds: string[],
): Promise<void> {
  if (!currentBooking.value) {
    // Another window can delete the booking while the form is open.
    if (bookingId.value !== 'new') return
    const created = await bookingStore.createBooking(payload, linkedIds)
    editing.value = false
    await router.replace({
      name: 'booking-detail',
      params: { slug: slug.value, bookingId: created.id },
    })
    return
  }

  const updated: PersistedBooking = {
    ...currentBooking.value,
    ...payload,
    id: currentBooking.value.id,
    created_at: currentBooking.value.created_at,
    updated_at: currentBooking.value.updated_at,
  }
  await bookingStore.updateBooking(updated, linkedIds)
  editing.value = false
}

const deleteButton =
  useTemplateRef<InstanceType<typeof PaperButton>>('deleteButton')
const {
  asked: bookingToDelete,
  ask: askToDelete,
  keep: keepBooking,
  close: closeDeleteQuestion,
} = useSafeQuestion<string>(() => deleteButton.value?.$el as HTMLElement)
watch([editing, currentBookingId], closeDeleteQuestion)

/** The files lie only on this phone, so the person must know that they go too. */
const filesToDelete = computed(() => {
  const names = bookingStore
    .getAttachments(currentBookingId.value)
    .map((file) => file.filename)
  return names.length > 0
    ? `This also deletes ${new Intl.ListFormat('en-GB').format(names)}.`
    : undefined
})

async function deleteCurrentBooking(): Promise<void> {
  closeDeleteQuestion()
  if (!currentBooking.value) return
  isDeleted.value = true
  await bookingStore.deleteBooking(currentBooking.value.id)
  await router.push({
    name: 'trip-detail',
    params: { slug: slug.value },
    query: { sheet: 'bookings' },
  })
}

async function setLinkedItemIds(itemIds: readonly string[]): Promise<void> {
  if (!currentBooking.value) return
  await bookingStore.replaceLinkedItems(currentBooking.value.id, itemIds)
}

async function toggleItemLink(item: PersistedItem): Promise<void> {
  if (!currentBooking.value) return
  const next = new Set(linkedItemIds.value)
  if (next.has(item.id)) {
    next.delete(item.id)
  } else {
    next.add(item.id)
  }
  await setLinkedItemIds([...next])
}
</script>

<template>
  <div class="min-h-full">
    <div class="booking-page">
      <PaperSheet v-if="asksToLeave" class="booking-page__question">
        <LeaveQuestion @stay="stay" @leave="leave" />
      </PaperSheet>
      <TripMissing
        v-if="context.error && !context.loading"
        :because="context.error === TRIP_NOT_FOUND ? 'missing' : 'unreadable'"
      />
      <PaperSheet v-else-if="isMissing">
        <PaperMissing
          title="Booking not found"
          next-step="The trip has no booking at this address."
          :to="{
            name: 'trip-detail',
            params: { slug },
            query: { sheet: 'bookings' },
          }"
          action="See all bookings"
        />
      </PaperSheet>
      <PaperSheet v-else>
        <nav class="booking-back">
          <router-link
            v-if="fromToday"
            class="paper-button"
            data-kind="quiet"
            :to="{ name: 'today', params: { slug } }"
          >
            <FieldIcon name="back" /> Back to Today
          </router-link>
          <router-link
            v-else-if="backToStop"
            class="paper-button"
            data-kind="quiet"
            :to="{
              name: 'trip-detail',
              params: { slug },
              query: { stop: backToStop },
            }"
          >
            <FieldIcon name="back" /> Back to the plan
          </router-link>
          <router-link
            v-else
            class="paper-button"
            data-kind="quiet"
            :to="{
              name: 'trip-detail',
              params: { slug },
              query: { sheet: 'bookings' },
            }"
          >
            <FieldIcon name="back" /> Back to bookings
          </router-link>
        </nav>

        <PaperTitle
          :title="
            currentBooking?.name ??
            stopToBook?.name ??
            (isNewForm() ? 'New booking' : 'Booking')
          "
          :detail="currentBooking || stopToBook ? 'Booking' : undefined"
        >
          <template #action>
            <PaperButton
              v-if="currentBooking && !editing && !readOnly"
              kind="primary"
              @click="editing = true"
            >
              <FieldIcon name="builder" /> Edit
            </PaperButton>
          </template>
        </PaperTitle>

        <PaperMessage v-if="context.loading" kind="status">
          Opening the booking…
        </PaperMessage>

        <template v-else>
          <PaperMessage v-if="bookingStore.error" kind="alert">
            {{ bookingStore.error }}
          </PaperMessage>

          <template v-if="editing" />
          <template v-else>
            <template v-if="cameForCode && !readOnly">
              <BookingCodeCard
                v-if="!currentBooking?.confirmation_code"
                :busy="bookingStore.loading"
                @save="write(saveCode($event))"
              />
              <BookingFiles
                :booking-id="currentBookingId"
                :ensure-booking="ensureBooking"
              />
            </template>

            <template v-if="currentBooking">
              <BookingCard
                :booking="currentBooking"
                :linked-item-count="linkedItems.length"
                :attachment-count="
                  bookingStore.getAttachments(currentBooking.id).length
                "
              />
              <BookingFacts v-if="readOnly" :booking="currentBooking" />

              <BookingFiles
                v-if="!cameForCode && !readOnly"
                :booking-id="currentBookingId"
                :ensure-booking="ensureBooking"
              />

              <BookingStops
                :linked-items="linkedItems"
                :linked-item-ids="linkedItemIds"
                :days="context.days"
                :items-by-day-id="context.itemsByDayId"
                :read-only="readOnly"
                @toggle="write(toggleItemLink($event))"
              />

              <SafeQuestion
                v-if="bookingToDelete && !readOnly"
                question="Delete this booking?"
                :note="filesToDelete"
                is-final
                keep-label="Keep booking"
                lose-label="Delete booking"
                @keep="keepBooking"
                @lose="write(deleteCurrentBooking())"
                @keydown.esc="keepBooking"
              />
              <PaperButton
                v-else-if="!readOnly"
                ref="deleteButton"
                kind="quiet"
                @click="askToDelete(currentBooking.id)"
              >
                <FieldIcon name="delete" /> Delete booking
              </PaperButton>
            </template>
          </template>
        </template>
      </PaperSheet>

      <fieldset
        v-if="editing && !context.loading && !context.error"
        :disabled="bookingStore.loading"
      >
        <BookingForm
          ref="form"
          :booking="currentBooking"
          :trip-id="context.trip?.id ?? ''"
          :items="context.items"
          :days="context.days"
          :linked-item-ids="linkedItemIds"
          :default-currency="context.trip?.home_currency ?? ''"
          :status-options="
            bookingStore.allowedStatuses(currentBooking?.status ?? 'pending')
          "
          @save="(payload, ids) => write(handleSave(payload, ids))"
          @cancel="tryClose"
        />
      </fieldset>
    </div>
  </div>
</template>

<style scoped>
.booking-page {
  padding-block-end: var(--paper-section);
}

/* Keep the answers in sight while the person chooses. Let the question scroll
   away when the next link or field has focus, so it cannot cover that link. */
.booking-page__question:focus-within {
  position: sticky;
}
.booking-page__question {
  inset-block-start: 0;
  z-index: 1;
  background: var(--paper-bg);
  padding-block: var(--paper-gap);
  border-block-end: var(--paper-line);
}

.booking-page > fieldset {
  margin-block-start: var(--paper-section);
}

/* On a narrow screen, Edit goes under a long name, so no word breaks. */
.booking-page :deep(.paper-title) {
  flex-wrap: wrap;
}

.booking-page :deep(.paper-title > div) {
  flex-basis: calc(var(--paper-hit) * 5);
}

.booking-back a {
  justify-content: flex-start;
  padding-inline: 0;
}
</style>
