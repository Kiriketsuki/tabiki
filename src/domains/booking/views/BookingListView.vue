<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { useBookingStore } from '@/domains/booking/stores/booking-store'
import BookingCard from '@/domains/booking/components/BookingCard.vue'
import type { PersistedBooking } from '@/domains/booking/models/persisted'

const route = useRoute()
const router = useRouter()
const context = useTripContextStore()
const bookingStore = useBookingStore()
const db = inject(DB_KEY)
const sortOrder = ref<'date-asc' | 'date-desc'>('date-asc')

const slug = computed(() =>
  Array.isArray(route.params.slug) ? route.params.slug[0] : route.params.slug,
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

onMounted(loadTrip)
watch(() => route.params.slug, loadTrip)

function openBooking(booking: PersistedBooking): void {
  void router.push({
    name: 'booking-detail',
    params: { slug: slug.value, bookingId: booking.id },
  })
}

function createBooking(): void {
  void router.push({
    name: 'booking-detail',
    params: { slug: slug.value, bookingId: 'new' },
  })
}

const displayedBookings = computed(() => {
  const bookings = [...bookingStore.filteredBookings]
  return sortOrder.value === 'date-desc' ? bookings.reverse() : bookings
})
</script>

<template>
  <div class="min-h-full bg-slate-50">
    <div class="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <header
        class="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200 bg-white px-5 py-5 shadow-sm"
      >
        <div>
          <p
            class="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500"
          >
            <FieldIcon name="booking" /> Bookings
          </p>
          <h1 class="text-2xl font-semibold text-slate-900">
            {{ context.trip?.name ?? slug }}
          </h1>
          <p class="mt-1 text-sm text-slate-600">
            {{ bookingStore.filteredBookings.length }} booking{{
              bookingStore.filteredBookings.length === 1 ? '' : 's'
            }}
          </p>
        </div>

        <div class="flex gap-2">
          <router-link
            class="rounded-full border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            :to="{ name: 'trip-detail', params: { slug } }"
          >
            Back to trip
          </router-link>
          <button
            type="button"
            class="rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white"
            @click="createBooking"
          >
            <FieldIcon name="add" /> Add booking
          </button>
        </div>
      </header>

      <section
        class="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div class="grid gap-4 md:grid-cols-3">
          <label class="space-y-1 text-sm">
            <span class="font-medium text-slate-700">Type</span>
            <select
              v-model="bookingStore.typeFilter"
              class="w-full rounded-xl border border-slate-200 px-3 py-2"
            >
              <option value="all">All types</option>
              <option value="flight">Flight</option>
              <option value="hotel">Hotel</option>
              <option value="activity">Activity</option>
              <option value="restaurant">Restaurant</option>
              <option value="generic">Generic</option>
            </select>
          </label>
          <label class="space-y-1 text-sm">
            <span class="font-medium text-slate-700">Status</span>
            <select
              v-model="bookingStore.statusFilter"
              class="w-full rounded-xl border border-slate-200 px-3 py-2"
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          <label class="space-y-1 text-sm">
            <span class="font-medium text-slate-700">Sort</span>
            <select
              v-model="sortOrder"
              class="w-full rounded-xl border border-slate-200 px-3 py-2"
            >
              <option value="date-asc">Oldest first</option>
              <option value="date-desc">Newest first</option>
            </select>
          </label>
        </div>
      </section>

      <div
        v-if="context.loading || bookingStore.loading"
        class="rounded-3xl border border-slate-200 bg-white p-8 text-slate-500"
      >
        Loading bookings...
      </div>

      <div
        v-else-if="context.error || bookingStore.error"
        class="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-rose-700"
      >
        {{ context.error ?? bookingStore.error }}
      </div>

      <div v-else class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <BookingCard
          v-for="booking in displayedBookings"
          :key="booking.id"
          :booking="booking"
          :linked-item-count="
            context.bookingLinksByBookingId.get(booking.id)?.length ?? 0
          "
          :attachment-count="bookingStore.getAttachments(booking.id).length"
          class="cursor-pointer"
          @select="openBooking"
        />

        <div
          v-if="displayedBookings.length === 0"
          class="rounded-3xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500 md:col-span-2 xl:col-span-3"
        >
          <FieldIcon name="empty" /> No bookings match the current filters.
        </div>
      </div>
    </div>
  </div>
</template>
