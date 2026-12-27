<script setup lang="ts">
import { storageAdvice } from '@/shared/db/storage-full'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
import AttachmentList from '@/domains/booking/components/AttachmentList.vue'
import AttachmentUpload from '@/domains/booking/components/AttachmentUpload.vue'
import { canSaveAttachments } from '@/domains/booking/services/attachment-store'
import {
  AttachmentService,
  MAX_ATTACHMENT_BYTES,
  isPdf,
} from '@/domains/booking/services/AttachmentService'
import type {
  BookingAttachmentKind,
  PersistedBookingAttachment,
} from '@/domains/booking/models/persisted'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { BookingWriteInput } from '@/domains/booking/services/BookingService'

const route = useRoute()
const router = useRouter()
const context = useTripContextStore()
const readOnly = computed(() => context.readOnly)
provideTripReadOnly(readOnly)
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
  editing.value = bookingId.value === 'new' && !readOnly.value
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
    attachmentError.value = ''
    editing.value = bookingId.value === 'new' && !readOnly.value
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

// Prepare one PDF at a time to limit memory on phones.
const ticketStatus = ref<Record<string, string>>({})
let preparing = Promise.resolve()

const attachments = new AttachmentService()
let closed = false
onBeforeUnmount(() => {
  closed = true
})

function prepareOffline(ticket: PersistedBookingAttachment, file?: File) {
  const { id, file_path } = ticket
  ticketStatus.value[id] = 'Preparing PDF for offline use.'
  preparing = preparing.then(async () => {
    if (
      !file &&
      (closed ||
        currentBookingId.value !== ticket.booking_id ||
        !navigator.onLine)
    ) {
      delete ticketStatus.value[id]
      return
    }
    const ready = await import('../services/pdf-ticket')
      .then(async ({ prepareTicket }) =>
        prepareTicket(file ?? (await attachments.readAttachment(file_path))),
      )
      .catch(() => false)
    ticketStatus.value[id] = ready
      ? 'Ready for offline use.'
      : 'PDF saved. Open it while online or download it before you travel.'
  })
}

// Older tickets and restored backups have no saved maps yet.
watch(
  currentBookingId,
  (id) => {
    if (!id || !navigator.onLine) return
    for (const ticket of bookingStore.getAttachments(id)) {
      if (isPdf(ticket)) prepareOffline(ticket)
    }
  },
  { immediate: true },
)

async function attach(kind: BookingAttachmentKind, file: File) {
  attachmentError.value = ''
  try {
    const saved = await bookingStore.addAttachment(
      currentBookingId.value,
      kind,
      file,
    )
    if (isPdf(saved)) prepareOffline(saved, file)
  } catch (error) {
    attachmentError.value =
      storageAdvice(error) ??
      (file.size > MAX_ATTACHMENT_BYTES
        ? 'Choose a file of 25 MB or less.'
        : 'Tabiki could not save the attachment. Check the free space on this device and try again.')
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
  <div class="min-h-full bg-bg">
    <div class="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <header
        class="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-border bg-card px-5 py-5 shadow-sm"
      >
        <div>
          <p
            class="text-xs font-semibold uppercase tracking-[0.24em] text-ink-dim"
          >
            Booking detail
          </p>
          <h1 class="text-2xl font-semibold text-ink">
            {{ currentBooking?.name ?? (readOnly ? 'Booking' : 'New booking') }}
          </h1>
        </div>

        <div class="flex gap-2">
          <router-link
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
        Loading booking...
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

        <div v-else-if="currentBooking" class="space-y-6">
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
                  {{ readOnly ? 'Stops with this booking' : 'Linked items' }}
                </h2>
                <p v-if="!readOnly" class="text-sm text-ink-dim">
                  Link this booking to one or more itinerary items.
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
                  Unlink
                </button>
              </div>
              <p v-if="linkedItems.length === 0" class="text-sm text-ink-dim">
                {{
                  readOnly
                    ? 'No stop has this booking.'
                    : 'No linked items yet.'
                }}
              </p>
            </div>

            <div v-if="!readOnly" class="mt-5 space-y-2">
              <h3
                class="text-sm font-semibold uppercase tracking-[0.2em] text-ink-dim"
              >
                Available items
              </h3>
              <div v-for="day in context.days" :key="day.id" class="space-y-2">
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
                    {{ linkedItemIds.includes(item.id) ? 'Linked' : 'Link' }}
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section
            v-if="!readOnly"
            class="rounded-3xl border border-border bg-card p-5 shadow-sm"
          >
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="text-lg font-semibold text-ink">Attachments</h2>
                <p class="text-sm text-ink-dim">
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
              class="mt-3 text-sm text-accent-danger"
            >
              {{ attachmentError }}
            </p>
            <AttachmentList
              :ticket-status="ticketStatus"
              class="mt-4"
              :attachments="bookingStore.getAttachments(currentBookingId)"
              @delete="
                (attachmentId) =>
                  write(bookingStore.deleteAttachment(attachmentId))
              "
            />
          </section>

          <div v-if="!readOnly" class="flex justify-end">
            <button
              type="button"
              class="rounded-full border border-edge bg-accent-danger/10 px-4 py-2 text-sm font-semibold text-accent-danger"
              @click="write(deleteCurrentBooking())"
            >
              <FieldIcon name="delete" /> Delete booking
            </button>
          </div>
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
