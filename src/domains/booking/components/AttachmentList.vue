<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref, watch, onUnmounted } from 'vue'
import AttachmentPreview from './AttachmentPreview.vue'
import { downloadBlob } from '@/shared/download'
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/vue'
import type { PersistedBookingAttachment } from '@/domains/booking/models/persisted'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'

const props = defineProps<{
  attachments: readonly PersistedBookingAttachment[]
}>()

const emit = defineEmits<{
  delete: [attachmentId: string]
}>()

const attachmentService = new AttachmentService()
const opened = ref<{ filename: string; url: string }>()
const loading = ref(false)
const failed = ref<string>()
let generation = 0

function close() {
  if (opened.value) attachmentService.revokeObjectUrl(opened.value.url)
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

async function open(attachment: PersistedBookingAttachment) {
  if (loading.value) return
  const current = generation
  failed.value = undefined
  loading.value = true
  try {
    const blob = await attachmentService.readAttachment(attachment.file_path)
    if (current !== generation) return
    if (attachment.mime_type.startsWith('image/')) {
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
          {{ attachment.mime_type }} · {{ attachment.size_bytes }} bytes
        </p>
      </div>

      <div class="flex gap-2">
        <span
          v-if="failed === attachment.id"
          role="alert"
          class="text-sm text-accent-danger"
        >
          File unavailable
        </span>
        <button
          type="button"
          :disabled="loading"
          :aria-label="`${attachment.mime_type.startsWith('image/') ? 'Open' : 'Download'} ${attachment.filename}`"
          class="min-h-11 rounded-lg border border-ink-dim px-3 py-2 text-sm text-ink"
          @click="open(attachment)"
        >
          {{ attachment.mime_type.startsWith('image/') ? 'Open' : 'Download' }}
        </button>
        <button
          type="button"
          class="min-h-11 rounded-lg border border-ink-dim px-3 py-2 text-sm text-accent-danger"
          @click="emit('delete', attachment.id)"
        >
          <FieldIcon name="delete" /> Delete
        </button>
      </div>
    </div>

    <Dialog :open="!!opened" class="relative z-50" @close="close">
      <div class="fixed inset-0 flex items-center justify-center bg-scrim p-4">
        <DialogPanel
          v-if="opened"
          class="w-full max-w-2xl rounded-xl bg-card p-4"
        >
          <div class="flex items-center justify-between gap-3">
            <DialogTitle class="truncate font-medium text-ink">{{
              opened.filename
            }}</DialogTitle>
            <button type="button" class="min-h-11 px-3 text-ink" @click="close">
              Close
            </button>
          </div>
          <img
            :src="opened.url"
            :alt="opened.filename"
            class="mx-auto max-h-[70dvh] object-contain"
          />
        </DialogPanel>
      </div>
    </Dialog>
    <p v-if="attachments.length === 0" class="text-sm text-ink-dim">
      <FieldIcon name="empty" /> No attachments yet.
    </p>
  </div>
</template>
