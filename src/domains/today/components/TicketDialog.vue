<script setup lang="ts">
import { defineAsyncComponent, h, onUnmounted, ref } from 'vue'
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/vue'
import type { PersistedBookingAttachment } from '@/domains/booking/models/persisted'
import {
  AttachmentService,
  isPdf,
} from '@/domains/booking/services/AttachmentService'
import { useTicketSave } from '@/domains/booking/composables/use-ticket-save'
import { logger } from '@/shared/logger'
import { PaperButton } from '@/shared/ui/paper'

const props = defineProps<{ ticket: PersistedBookingAttachment }>()
const emit = defineEmits<{ close: [] }>()

const PdfTicket = defineAsyncComponent({
  loader: () => import('@/domains/booking/components/PdfTicket.vue'),
  loadingComponent: () => h('p', { role: 'status' }, 'Opening the ticket…'),
  errorComponent: () =>
    h(
      'p',
      { role: 'alert' },
      'Tabiki could not load the PDF viewer. Download the file to open it.',
    ),
})

const pdf = ref<Blob>()
const picture = ref<string>()
const isMissing = ref(false)
const { saving, notice, error, save } = useTicketSave()
let isClosed = false

async function read(): Promise<void> {
  try {
    const file = await new AttachmentService().readAttachment(
      props.ticket.file_path,
    )
    if (isClosed) return
    if (isPdf(props.ticket)) pdf.value = file
    else picture.value = URL.createObjectURL(file)
  } catch (error) {
    logger.error('[today] the ticket did not open', error)
    isMissing.value = true
  }
}
void read()
onUnmounted(() => {
  isClosed = true
  if (picture.value) URL.revokeObjectURL(picture.value)
})
</script>

<template>
  <Dialog :open="true" class="today-ticket" @close="emit('close')">
    <DialogPanel class="paper-viewer today-ticket__panel">
      <header>
        <DialogTitle>
          <bdi>{{ ticket.filename }}</bdi>
        </DialogTitle>
        <!-- The viewer cannot open a file with a password. -->
        <PaperButton
          v-if="pdf"
          kind="quiet"
          :aria-label="`Download ${ticket.filename}`"
          :disabled="saving"
          @click="save(pdf, ticket.filename)"
        >
          Download
        </PaperButton>
        <PaperButton @click="emit('close')">Close</PaperButton>
      </header>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="isMissing" role="alert">
        This file is missing. Open the booking to add it again.
      </p>
      <PdfTicket v-else-if="pdf" :file="pdf" />
      <img
        v-else-if="picture"
        class="today-ticket__picture"
        :src="picture"
        :alt="ticket.filename"
      />
      <p v-else role="status">Opening the ticket…</p>
    </DialogPanel>
  </Dialog>
</template>
