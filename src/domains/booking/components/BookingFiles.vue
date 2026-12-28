<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { storageAdvice } from '@/shared/db/storage-full'
import { PaperMessage } from '@/shared/ui/paper'
import { useBookingStore } from '@/domains/booking/stores/booking-store'
import AttachmentList from '@/domains/booking/components/AttachmentList.vue'
import AttachmentUpload from '@/domains/booking/components/AttachmentUpload.vue'
import { canSaveAttachments } from '@/domains/booking/services/attachment-store'
import { prepareSavedTicket } from '@/domains/booking/services/ticket-preparation'
import {
  AttachmentService,
  MAX_ATTACHMENT_BYTES,
  isPdf,
} from '@/domains/booking/services/AttachmentService'
import {
  VIEWER_NEEDS_SIGNAL,
  ViewerMissingError,
  hasViewer,
  keepViewer,
} from '@/domains/booking/services/pdf-viewer'
import type {
  BookingAttachmentKind,
  PersistedBookingAttachment,
} from '@/domains/booking/models/persisted'

const props = defineProps<{
  /** Empty until the booking of a stop exists. */
  bookingId: string
  /** Gives the ID of the booking, and makes the booking when it is missing. */
  ensureBooking: () => Promise<string>
}>()

const bookingStore = useBookingStore()
const attachmentSupport = ref<boolean>()
const attachmentError = ref('')

onMounted(async () => {
  attachmentSupport.value = await canSaveAttachments()
})
watch(
  () => props.bookingId,
  () => (attachmentError.value = ''),
)

// Prepare one PDF at a time to limit memory on phones.
const READY = 'Ready for offline use.'
const ticketStatus = ref<Record<string, string>>({})
let preparing = Promise.resolve()

const attachments = new AttachmentService()
let closed = false
onBeforeUnmount(() => {
  closed = true
  window.removeEventListener('online', prepareSaved)
})

function prepareOffline(ticket: PersistedBookingAttachment, file?: File) {
  const { id, file_path } = ticket
  const canPrepare = () =>
    !closed && props.bookingId === ticket.booking_id && navigator.onLine
  ticketStatus.value[id] = 'Preparing PDF for offline use.'
  preparing = preparing.then(async () => {
    if (!file && !canPrepare()) {
      delete ticketStatus.value[id]
      return
    }
    const prepare = async () => {
      // A weak signal can stop the viewer before we even read the ticket.
      if (!file && !(await keepViewer())) return false
      const { prepareTicket } = await import('../services/pdf-ticket')
      if (file) return prepareTicket(file)
      if (!canPrepare()) return false
      return prepareSavedTicket(ticket, async () =>
        prepareTicket(await attachments.readAttachment(file_path)),
      )
    }
    const ready = await prepare().catch((error: unknown) =>
      error instanceof ViewerMissingError ? 'no viewer' : false,
    )
    ticketStatus.value[id] =
      ready === 'no viewer'
        ? VIEWER_NEEDS_SIGNAL
        : ready
          ? READY
          : 'PDF saved. Open it while online or download it before you travel.'
  })
}

// Older tickets and restored backups have no saved maps yet.
function prepareSaved(): void {
  const id = props.bookingId
  if (!id) return
  const tickets = bookingStore.getAttachments(id).filter(isPdf)
  if (navigator.onLine) {
    for (const ticket of tickets) {
      if (ticketStatus.value[ticket.id] !== READY) prepareOffline(ticket)
    }
    return
  }
  void hasViewer().then((isThere) => {
    if (isThere || navigator.onLine) return
    for (const { id } of tickets) ticketStatus.value[id] = VIEWER_NEEDS_SIGNAL
  })
}
watch(() => props.bookingId, prepareSaved, { immediate: true })
window.addEventListener('online', prepareSaved)

async function attach(kind: BookingAttachmentKind, file: File) {
  attachmentError.value = ''
  // A file that nobody can save must not leave a new booking behind.
  if (file.size > MAX_ATTACHMENT_BYTES) {
    attachmentError.value = 'Choose a file of 25 MB or less.'
    return
  }
  try {
    const id = await props.ensureBooking()
    const saved = await bookingStore.addAttachment(id, kind, file)
    if (isPdf(saved)) prepareOffline(saved, file)
  } catch (error) {
    attachmentError.value =
      storageAdvice(error) ??
      'Tabiki could not save the file. Check the free space on this device and try again.'
  }
}

// The store keeps the text for a failed write, and the page shows it.
async function remove(attachmentId: string): Promise<void> {
  try {
    await bookingStore.deleteAttachment(attachmentId)
  } catch (error) {
    if (!bookingStore.error) throw error
  }
}
</script>

<template>
  <section class="booking-files">
    <div>
      <h2>Files</h2>
      <small>Keep emails, tickets and photos with the booking.</small>
    </div>
    <div v-if="attachmentSupport" class="booking-files__add">
      <AttachmentUpload
        kind="document"
        label="Add a file"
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
      This browser cannot save files. Update it and try again.
    </p>

    <PaperMessage v-if="attachmentError" kind="alert">
      {{ attachmentError }}
    </PaperMessage>
    <AttachmentList
      :ticket-status="ticketStatus"
      :attachments="bookingStore.getAttachments(bookingId)"
      @delete="remove"
    />
  </section>
</template>

<style scoped>
.booking-files {
  display: grid;
  gap: var(--paper-gap);
  border-block-start: var(--paper-fold);
  padding-block-start: var(--paper-gap);
}

h2 {
  font: var(--paper-text);
  font-weight: 700;
}

.booking-files__add {
  display: grid;
  grid-template-columns: repeat(
    auto-fit,
    minmax(calc(var(--paper-hit) * 3), 1fr)
  );
  gap: var(--paper-gap);
}
</style>
