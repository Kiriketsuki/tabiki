<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { useBookingStore } from '@/domains/booking/stores/booking-store'
import BookingCard from '@/domains/booking/components/BookingCard.vue'
import BookingForm from '@/domains/booking/components/BookingForm.vue'
import AttachmentList from '@/domains/booking/components/AttachmentList.vue'
import AttachmentUpload from '@/domains/booking/components/AttachmentUpload.vue'
import { canSaveAttachments } from '@/domains/booking/services/attachment-store'
import { MAX_ATTACHMENT_BYTES } from '@/domains/booking/services/AttachmentService'
import type { BookingAttachmentKind } from '@/domains/booking/models/persisted'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { BookingWriteInput } from '@/domains/booking/services/BookingService'

const route = useRoute()
const router = useRouter()
const context = useTripContextStore()
const bookingStore = useBookingStore()
const db = inject(DB_KEY)

const editing = ref(false)
const attachmentSupport = ref<boolean>()
const attachmentError = ref('')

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
  void canSaveAttachments().then((available) => {
    attachmentSupport.value = available
  })
  await loadTrip()
  editing.value = bookingId.value === 'new'
})

watch(() => route.params.slug, loadTrip)
watch(
  () => route.params.bookingId,
  () => {
    attachmentError.value = ''
    editing.value = bookingId.value === 'new'
  },
)

const currentBooking = computed<PersistedBooking | null>(() => {
  if (bookingId.value === 'new') return null
  return (
    bookingStore.bookings.find((booking) => booking.id === bookingId.value) ??
    null
  )
})

const currentBookingId = computed(() => currentBooking.value?.id ?? '')

async function attach(kind: BookingAttachmentKind, file: File) {
  attachmentError.value = ''
  try {
    await bookingStore.addAttachment(currentBookingId.value, kind, file)
  } catch {
    attachmentError.value =
      file.size > MAX_ATTACHMENT_BYTES
        ? 'Choose a file of 25 MB or less.'
        : 'Tabiki could not save the attachment. Check the free space on this device and try again.'
  }
}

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

async function handleSave(
  payload: BookingWriteInput,
  linkedIds: string[],
): Promise<void> {
  if (bookingId.value === 'new') {
    const created = await bookingStore.createBooking(payload, linkedIds)
    editing.value = false
    await router.replace({
      name: 'booking-detail',
      params: { slug: slug.value, bookingId: created.id },
    })
    return
  }

  if (!currentBooking.value) return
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
  <div class="min-h-full bg-slate-50">
    <div class="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <header
        class="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200 bg-white px-5 py-5 shadow-sm"
      >
        <div>
          <p
            class="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500"
          >
            Booking detail
          </p>
          <h1 class="text-2xl font-semibold text-slate-900">
            {{ currentBooking?.name ?? 'New booking' }}
          </h1>
        </div>

        <div class="flex gap-2">
          <router-link
            class="inline-flex min-h-11 items-center rounded-full border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            :to="{
              name: 'trip-detail',
              params: { slug },
              query: { sheet: 'bookings' },
            }"
          >
            Back to bookings
          </router-link>
          <button
            v-if="currentBooking && !editing"
            type="button"
            class="rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white"
            @click="editing = true"
          >
            <FieldIcon name="builder" /> Edit
          </button>
        </div>
      </header>

      <div
        v-if="context.loading || bookingStore.loading"
        class="rounded-3xl border border-slate-200 bg-white p-8 text-slate-500"
      >
        Loading booking...
      </div>

      <div
        v-else-if="context.error || bookingStore.error"
        class="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-rose-700"
      >
        {{ context.error ?? bookingStore.error }}
      </div>

      <template v-else>
        <div
          v-if="editing"
          class="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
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
            @save="handleSave"
            @cancel="editing = false"
          />
        </div>

        <div v-else-if="currentBooking" class="space-y-6">
          <BookingCard
            :booking="currentBooking"
            :linked-item-count="linkedItems.length"
            :attachment-count="
              bookingStore.getAttachments(currentBooking.id).length
            "
          />

          <section
            class="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div class="flex items-center justify-between gap-3">
              <div>
                <h2 class="text-lg font-semibold text-slate-900">
                  Linked items
                </h2>
                <p class="text-sm text-slate-500">
                  Link this booking to one or more itinerary items.
                </p>
              </div>
            </div>

            <div class="mt-4 space-y-3">
              <div
                v-for="item in linkedItems"
                :key="item.id"
                class="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2"
              >
                <div>
                  <p class="text-sm font-medium text-slate-900">
                    {{ item.name }}
                  </p>
                  <p class="text-xs text-slate-500">
                    {{ itemDayLabel(item) }} · {{ item.type }}
                  </p>
                </div>
                <button
                  type="button"
                  class="rounded-full px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  @click="toggleItemLink(item)"
                >
                  Unlink
                </button>
              </div>
              <p v-if="linkedItems.length === 0" class="text-sm text-slate-500">
                No linked items yet.
              </p>
            </div>

            <div class="mt-5 space-y-2">
              <h3
                class="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500"
              >
                Available items
              </h3>
              <div v-for="day in context.days" :key="day.id" class="space-y-2">
                <p class="text-sm font-medium text-slate-700">
                  Day {{ day.day_number
                  }}{{ day.title ? ` · ${day.title}` : '' }}
                </p>
                <div
                  v-for="item in context.itemsByDayId.get(day.id) ?? []"
                  :key="item.id"
                  class="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2"
                >
                  <div>
                    <p class="text-sm text-slate-900">{{ item.name }}</p>
                    <p class="text-xs text-slate-500">
                      {{ item.time_start ?? 'All day' }}
                    </p>
                  </div>
                  <button
                    type="button"
                    class="rounded-full px-3 py-1 text-xs font-semibold"
                    :class="
                      linkedItemIds.includes(item.id)
                        ? 'bg-slate-100 text-slate-700'
                        : 'bg-slate-900 text-white'
                    "
                    @click="toggleItemLink(item)"
                  >
                    {{ linkedItemIds.includes(item.id) ? 'Linked' : 'Link' }}
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section
            class="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="text-lg font-semibold text-slate-900">
                  Attachments
                </h2>
                <p class="text-sm text-slate-500">
                  Store confirmation emails, PDFs, and photos with the booking.
                </p>
              </div>
              <div v-if="attachmentSupport" class="flex flex-wrap gap-2">
                <AttachmentUpload
                  kind="document"
                  label="Attach document"
                  accept=".pdf,image/*,message/rfc822"
                  @select="attach('document', $event)"
                />
                <AttachmentUpload
                  kind="photo"
                  label="Take photo"
                  accept="image/*"
                  capture="environment"
                  @select="attach('photo', $event)"
                />
              </div>
              <p v-else-if="attachmentSupport === false" role="status">
                This browser cannot save attachments. Update your browser and
                try again.
              </p>
            </div>

            <p
              v-if="attachmentError"
              role="alert"
              class="mt-3 text-sm text-rose-700"
            >
              {{ attachmentError }}
            </p>
            <AttachmentList
              class="mt-4"
              :attachments="bookingStore.getAttachments(currentBookingId)"
              @delete="
                (attachmentId) => bookingStore.deleteAttachment(attachmentId)
              "
            />
          </section>

          <div class="flex justify-end">
            <button
              type="button"
              class="rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700"
              @click="deleteCurrentBooking"
            >
              <FieldIcon name="delete" /> Delete booking
            </button>
          </div>
        </div>

        <div
          v-else
          class="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500"
        >
          Booking not found.
        </div>
      </template>
    </div>
  </div>
</template>
