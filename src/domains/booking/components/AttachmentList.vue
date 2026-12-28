<script setup lang="ts">
import { rememberOpener } from '@/shared/ui/use-focus-return'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import { defineAsyncComponent, h, ref, watch, onUnmounted } from 'vue'
import AttachmentPreview from './AttachmentPreview.vue'
import { downloadBlob } from '@/shared/download'
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/vue'
import { fileSizeText } from '@/domains/booking/services/booking-words'
import type { PersistedBookingAttachment } from '@/domains/booking/models/persisted'
import {
  AttachmentService,
  isPdf,
} from '@/domains/booking/services/AttachmentService'

const props = defineProps<{
  attachments: readonly PersistedBookingAttachment[]
  ticketStatus?: Record<string, string>
}>()

const emit = defineEmits<{
  delete: [attachmentId: string]
}>()

const attachmentService = new AttachmentService()
const PdfTicket = defineAsyncComponent({
  loader: () => import('./PdfTicket.vue'),
  errorComponent: () =>
    h(
      'p',
      { role: 'alert' },
      'Tabiki could not load the PDF viewer. Download the file to open it.',
    ),
})
const opened = ref<{ filename: string; url?: string; pdf?: Blob }>()
const loading = ref(false)
const failed = ref<string>()
let generation = 0
let giveFocusBack = () => {}

function close() {
  if (!opened.value) return
  if (opened.value.url) attachmentService.revokeObjectUrl(opened.value.url)
  opened.value = undefined
  giveFocusBack()
}

function reset() {
  generation++
  close()
  failed.value = undefined
  loading.value = false
}

watch(() => props.attachments, reset)
onUnmounted(reset)

function action(attachment: PersistedBookingAttachment) {
  return isPdf(attachment) || attachment.mime_type.startsWith('image/')
    ? 'Open'
    : 'Download'
}

async function open(attachment: PersistedBookingAttachment) {
  if (loading.value) return
  const current = generation
  // The button loses the focus while it waits for the file.
  giveFocusBack = rememberOpener()
  failed.value = undefined
  loading.value = true
  try {
    const blob = await attachmentService.readAttachment(attachment.file_path)
    if (current !== generation) return
    if (isPdf(attachment)) {
      opened.value = { filename: attachment.filename, pdf: blob }
    } else if (attachment.mime_type.startsWith('image/')) {
      opened.value = {
        filename: attachment.filename,
        url: URL.createObjectURL(blob),
      }
    } else {
      downloadBlob(blob, attachment.filename)
    }
  } catch {
    if (current === generation) failed.value = attachment.id
  } finally {
    if (current === generation) loading.value = false
  }
}
</script>

<template>
  <div>
    <div
      v-for="attachment in attachments"
      :key="attachment.id"
      class="file-row"
      data-file-row
    >
      <div class="file-row__picture">
        <AttachmentPreview
          v-if="attachment.kind === 'photo'"
          :path="attachment.thumbnail_path || attachment.file_path"
          :filename="attachment.filename"
        />
        <FieldIcon v-else name="attachment" />
      </div>

      <div class="file-row__text">
        <p>{{ attachment.filename }}</p>
        <small>{{ fileSizeText(attachment.size_bytes) }}</small>
        <small v-if="ticketStatus?.[attachment.id]" role="status">
          {{ ticketStatus[attachment.id] }}
        </small>
      </div>

      <div class="file-row__actions">
        <span
          v-if="failed === attachment.id"
          role="alert"
          class="file-row__fault"
        >
          This file is missing
        </span>
        <PaperButton
          :disabled="loading"
          :aria-label="`${action(attachment)} ${attachment.filename}`"
          @click="open(attachment)"
        >
          {{ action(attachment) }}
        </PaperButton>
        <PaperButton @click="emit('delete', attachment.id)">
          <FieldIcon name="delete" /> Delete
        </PaperButton>
      </div>
    </div>

    <Dialog :open="!!opened" class="relative z-50" @close="close">
      <div class="fixed inset-0">
        <DialogPanel
          v-if="opened"
          class="viewer flex h-dvh flex-col pt-[env(safe-area-inset-top)] pb-(--safe-bottom)"
        >
          <div class="viewer__head">
            <DialogTitle class="viewer__name">{{
              opened.filename
            }}</DialogTitle>
            <PaperButton
              v-if="opened.pdf"
              :aria-label="`Download ${opened.filename}`"
              @click="downloadBlob(opened.pdf, opened.filename)"
            >
              Download
            </PaperButton>
            <PaperButton @click="close">Close</PaperButton>
          </div>
          <PdfTicket v-if="opened.pdf" :file="opened.pdf" />
          <img
            v-else
            :src="opened.url"
            :alt="opened.filename"
            class="viewer__photo"
          />
        </DialogPanel>
      </div>
    </Dialog>
    <p v-if="attachments.length === 0">
      <FieldIcon name="empty" /> No files yet.
    </p>
  </div>
</template>

<style scoped>
.file-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--paper-gap);
  border-block-end: var(--paper-line);
  border-color: var(--paper-rule);
  padding-block: var(--paper-gap);
}

.file-row__picture {
  display: grid;
  place-items: center;
  inline-size: var(--paper-hit);
  block-size: var(--paper-hit);
  overflow: hidden;
}

.file-row__text {
  display: grid;
  flex: 1;
  min-inline-size: calc(var(--paper-hit) * 2);
  overflow-wrap: anywhere;
}

.file-row__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--paper-gap);
  margin-inline-start: auto;
}

.file-row__fault {
  color: var(--paper-pen);
}

.viewer {
  inline-size: 100%;
  background: var(--paper-bg);
  color: var(--paper-ink);
  font: var(--paper-text);
}

.viewer__head {
  display: flex;
  align-items: center;
  gap: var(--paper-gap);
  padding: var(--paper-unit) var(--paper-gap);
}

.viewer__name {
  flex: 1;
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 700;
}

.viewer__photo {
  flex: 1;
  min-block-size: 0;
  inline-size: 100%;
  object-fit: contain;
}
</style>
