<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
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

function close() {
  if (opened.value?.url) attachmentService.revokeObjectUrl(opened.value.url)
  opened.value = undefined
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
  <div class="space-y-3">
    <div
      v-for="attachment in attachments"
      :key="attachment.id"
      class="flex flex-wrap items-center gap-3 rounded-xl border border-border px-3 py-3"
    >
      <div
        class="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-bg text-ink-dim"
      >
        <AttachmentPreview
          v-if="attachment.kind === 'photo'"
          :path="attachment.thumbnail_path || attachment.file_path"
          :filename="attachment.filename"
        />
        <FieldIcon v-else name="attachment" />
      </div>

      <div class="min-w-28 flex-1">
        <p class="truncate text-sm font-medium text-ink">
          {{ attachment.filename }}
        </p>
        <p class="text-xs text-ink-dim">
          {{ fileSizeText(attachment.size_bytes) }}
        </p>
        <p
          v-if="ticketStatus?.[attachment.id]"
          role="status"
          class="text-xs text-ink"
        >
          {{ ticketStatus[attachment.id] }}
        </p>
      </div>

      <div class="flex gap-2">
        <span
          v-if="failed === attachment.id"
          role="alert"
          class="text-sm text-accent-danger"
        >
          This file is missing
        </span>
        <button
          type="button"
          :disabled="loading"
          :aria-label="`${action(attachment)} ${attachment.filename}`"
          class="min-h-11 rounded-lg border border-edge px-3 py-2 text-sm text-ink"
          @click="open(attachment)"
        >
          {{ action(attachment) }}
        </button>
        <button
          type="button"
          class="min-h-11 rounded-lg border border-edge px-3 py-2 text-sm text-accent-danger"
          @click="emit('delete', attachment.id)"
        >
          <FieldIcon name="delete" /> Delete
        </button>
      </div>
    </div>

    <Dialog :open="!!opened" class="relative z-50" @close="close">
      <div
        class="fixed inset-0 flex items-center justify-center bg-scrim"
        :class="{ 'p-4': !opened?.pdf }"
      >
        <DialogPanel
          v-if="opened"
          class="w-full bg-card"
          :class="
            opened.pdf
              ? 'flex h-dvh flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
              : 'max-w-2xl rounded-xl p-4'
          "
        >
          <div
            class="flex items-center justify-between gap-3"
            :class="{ 'pl-3': opened.pdf }"
          >
            <DialogTitle class="truncate font-medium text-ink">{{
              opened.filename
            }}</DialogTitle>
            <button
              v-if="opened.pdf"
              type="button"
              class="ml-auto min-h-11 px-1 text-ink"
              :aria-label="`Download ${opened.filename}`"
              @click="downloadBlob(opened.pdf, opened.filename)"
            >
              Download
            </button>
            <button type="button" class="min-h-11 px-3 text-ink" @click="close">
              Close
            </button>
          </div>
          <PdfTicket v-if="opened.pdf" :file="opened.pdf" />
          <img
            v-else
            :src="opened.url"
            :alt="opened.filename"
            class="mx-auto max-h-[70dvh] object-contain"
          />
        </DialogPanel>
      </div>
    </Dialog>
    <p v-if="attachments.length === 0" class="text-sm text-ink-dim">
      <FieldIcon name="empty" /> No files yet.
    </p>
  </div>
</template>
