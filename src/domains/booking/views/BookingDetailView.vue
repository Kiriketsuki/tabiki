<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { provideTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useFollowedChanges } from '@/domains/sharing/followed-changes'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { useBookingStore } from '@/domains/booking/stores/booking-store'
import BookingFacts from '@/domains/booking/components/BookingFacts.vue'
import BookingCard from '@/domains/booking/components/BookingCard.vue'
import BookingForm from '@/domains/booking/components/BookingForm.vue'
import BookingCodeCard from '@/domains/booking/components/BookingCodeCard.vue'
import BookingFiles from '@/domains/booking/components/BookingFiles.vue'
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
    editing.value = isNewForm()
  },
)

/** A tap on the booking line of the Today screen leads here. */
const fromToday = computed(() => route.query.from === 'today')

/** The booking that the address names, or the one of the stop from Today. */
const currentBooking = computed<PersistedBooking | null>(() => {
  const { bookings } = bookingStore
  if (bookingId.value !== 'new') {
    return bookings.find(({ id }) => id === bookingId.value) ?? null
  }
  if (!fromToday.value) return null
  const links = context.bookingLinksByItemId.get(String(route.query.stop)) ?? []
  const ids = new Set(links.map((link) => link.booking_id))
  return (
    bookings.find(({ id, status }) => ids.has(id) && status !== 'cancelled') ??
    null
  )
})

/** A stop with the mark "booked", and no booking in the app yet. */
const stopToBook = computed(() =>
  !readOnly.value &&
  fromToday.value &&
  bookingId.value === 'new' &&
  !currentBooking.value
    ? context.items.find((item) => item.id === route.query.stop)
    : undefined,
)

const isNewForm = () =>
  !readOnly.value &&
  bookingId.value === 'new' &&
  !currentBooking.value &&
  !stopToBook.value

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

function itemDayLabel(item: PersistedItem): string {
  const day = context.days.find((candidate) => candidate.id === item.day_id)
  return day ? `Day ${day.day_number}` : 'Unknown day'
}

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

async function deleteCurrentBooking(): Promise<void> {
  if (!currentBooking.value) return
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
  <div class="min-h-full bg-bg">
    <div class="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <header
        class="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-border bg-card px-5 py-5 shadow-sm"
      >
        <div>
          <p
            class="text-xs font-semibold uppercase tracking-[0.24em] text-ink-dim"
          >
            Booking
          </p>
          <h1 class="text-2xl font-semibold text-ink">
            {{
              currentBooking?.name ??
              stopToBook?.name ??
              (readOnly ? 'Booking' : 'New booking')
            }}
          </h1>
        </div>

        <div class="flex gap-2">
          <router-link
            v-if="fromToday"
            class="inline-flex min-h-11 items-center rounded-full border border-edge px-4 py-2 text-sm font-medium text-ink"
            :to="{ name: 'today', params: { slug } }"
          >
            Back to Today
          </router-link>
          <router-link
            v-else
            class="inline-flex min-h-11 items-center rounded-full border border-edge px-4 py-2 text-sm font-medium text-ink"
            :to="{
              name: 'trip-detail',
              params: { slug },
              query: { sheet: 'bookings' },
            }"
          >
            Back to bookings
          </router-link>
          <button
            v-if="currentBooking && !editing && !readOnly"
            type="button"
            class="rounded-full bg-accent-primary px-4 py-2 text-sm font-medium text-on-accent"
            @click="editing = true"
          >
            <FieldIcon name="builder" /> Edit
          </button>
        </div>
      </header>

      <div
        v-if="context.loading"
        class="rounded-3xl border border-border bg-card p-8 text-ink-dim"
      >
        Opening the booking…
      </div>

      <div
        v-else-if="context.error"
        class="rounded-3xl border border-rule bg-accent-danger/10 p-6 text-accent-danger"
      >
        {{ context.error }}
      </div>

      <template v-else>
        <p v-if="bookingStore.error" role="alert" class="text-accent-danger">
          {{ bookingStore.error }}
        </p>
        <fieldset
          v-if="editing"
          :disabled="bookingStore.loading"
          class="rounded-3xl border border-border bg-card p-5 shadow-sm"
        >
          <BookingForm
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
            @cancel="editing = false"
          />
        </fieldset>

        <div v-else-if="currentBooking || stopToBook" class="space-y-6">
          <template v-if="fromToday && !readOnly">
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

            <section
              class="rounded-3xl border border-border bg-card p-5 shadow-sm"
            >
              <div class="flex items-center justify-between gap-3">
                <div>
                  <h2 class="text-lg font-semibold text-ink">
                    Stops with this booking
                  </h2>
                  <p v-if="!readOnly" class="text-sm text-ink-dim">
                    Add the stops that belong to this booking.
                  </p>
                </div>
              </div>

              <div class="mt-4 space-y-3">
                <div
                  v-for="item in linkedItems"
                  :key="item.id"
                  class="flex items-center justify-between rounded-xl border border-border px-3 py-2"
                >
                  <div>
                    <p class="text-sm font-medium text-ink">
                      {{ item.name }}
                    </p>
                    <p class="text-xs text-ink-dim">
                      {{ itemDayLabel(item) }} · {{ item.type }}
                    </p>
                  </div>
                  <button
                    v-if="!readOnly"
                    type="button"
                    class="rounded-full px-3 py-1 text-xs font-semibold text-accent-danger hover:bg-accent-danger/10"
                    @click="write(toggleItemLink(item))"
                  >
                    Remove
                  </button>
                </div>
                <p v-if="linkedItems.length === 0" class="text-sm text-ink-dim">
                  {{ readOnly ? 'No stop has this booking.' : 'No stops yet.' }}
                </p>
              </div>

              <div v-if="!readOnly" class="mt-5 space-y-2">
                <h3
                  class="text-sm font-semibold uppercase tracking-[0.2em] text-ink-dim"
                >
                  Other stops
                </h3>
                <div
                  v-for="day in context.days"
                  :key="day.id"
                  class="space-y-2"
                >
                  <p class="text-sm font-medium text-ink">
                    Day {{ day.day_number
                    }}{{ day.title ? ` · ${day.title}` : '' }}
                  </p>
                  <div
                    v-for="item in context.itemsByDayId.get(day.id) ?? []"
                    :key="item.id"
                    class="flex items-center justify-between rounded-xl border border-border px-3 py-2"
                  >
                    <div>
                      <p class="text-sm text-ink">{{ item.name }}</p>
                      <p class="text-xs text-ink-dim">
                        {{ item.time_start ?? 'All day' }}
                      </p>
                    </div>
                    <button
                      type="button"
                      class="rounded-full border px-3 py-1 text-xs font-semibold"
                      :class="
                        linkedItemIds.includes(item.id)
                          ? 'border-edge bg-bg text-ink'
                          : 'border-accent-primary bg-accent-primary text-on-accent'
                      "
                      @click="write(toggleItemLink(item))"
                    >
                      {{ linkedItemIds.includes(item.id) ? 'Added' : 'Add' }}
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <BookingFiles
              v-if="!fromToday && !readOnly"
              :booking-id="currentBookingId"
              :ensure-booking="ensureBooking"
            />

            <div v-if="!readOnly" class="flex justify-end">
              <button
                type="button"
                class="rounded-full border border-edge bg-accent-danger/10 px-4 py-2 text-sm font-semibold text-accent-danger"
                @click="write(deleteCurrentBooking())"
              >
                <FieldIcon name="delete" /> Delete booking
              </button>
            </div>
          </template>
        </div>

        <div
          v-else
          class="rounded-3xl border border-dashed border-border bg-card p-8 text-center text-ink-dim"
        >
          Booking not found.
        </div>
      </template>
    </div>
  </div>
</template>
