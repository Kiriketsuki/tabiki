<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref, watch } from 'vue'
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
const previewUrls = ref<Record<string, string>>({})

const opened = ref<PersistedBookingAttachment>()

watch(
  () => props.attachments,
  async (attachments, _, onCleanup) => {
    let active = true
    opened.value = undefined
    previewUrls.value = {}
    onCleanup(() => {
      active = false
      for (const url of Object.values(previewUrls.value)) {
        URL.revokeObjectURL(url)
      }
    })
    for (const attachment of attachments) {
      try {
        const url = await attachmentService.createObjectUrl(
          attachment.file_path,
        )
        if (!active) {
          URL.revokeObjectURL(url)
          return
        }
        previewUrls.value[attachment.id] = url
      } catch {
        if (!active) return
        previewUrls.value[attachment.id] = ''
      }
    }
  },
  { immediate: true },
)
</script>

<template>
  <div class="space-y-3">
    <div
      v-for="attachment in attachments"
      :key="attachment.id"
      class="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 px-3 py-3"
    >
      <div
        class="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 text-slate-500"
      >
        <img
          v-if="attachment.kind === 'photo' && previewUrls[attachment.id]"
          :src="previewUrls[attachment.id]"
          :alt="attachment.filename"
          class="h-full w-full object-cover"
        />
        <span v-else class="text-xs font-semibold uppercase">
          <FieldIcon
            :name="attachment.kind === 'photo' ? 'cover' : 'attachment'"
          />
          {{ attachment.kind }}
        </span>
      </div>

      <div class="min-w-28 flex-1">
        <p class="truncate text-sm font-medium text-slate-900">
          {{ attachment.filename }}
        </p>
        <p class="text-xs text-slate-500">
          {{ attachment.mime_type }} · {{ attachment.size_bytes }} bytes
        </p>
      </div>

      <div class="flex gap-2">
        <span
          v-if="previewUrls[attachment.id] === ''"
          class="text-sm text-rose-700"
        >
          File unavailable
        </span>
        <button
          v-else-if="
            previewUrls[attachment.id] &&
            attachment.mime_type.startsWith('image/')
          "
          type="button"
          :aria-label="`Open ${attachment.filename}`"
          class="min-h-11 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700"
          @click="opened = attachment"
        >
          Open
        </button>
        <a
          v-else-if="previewUrls[attachment.id]"
          :href="previewUrls[attachment.id]"
          :download="attachment.filename"
          :aria-label="`Download ${attachment.filename}`"
          class="inline-flex min-h-11 items-center rounded-lg border border-slate-200 px-3 text-sm text-slate-700"
          >Download</a
        >
        <button
          type="button"
          class="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-600"
          @click="emit('delete', attachment.id)"
        >
          <FieldIcon name="delete" /> Delete
        </button>
      </div>
    </div>

    <Dialog :open="!!opened" class="relative z-50" @close="opened = undefined">
      <div
        class="fixed inset-0 flex items-center justify-center bg-black/70 p-4"
      >
        <DialogPanel
          v-if="opened"
          class="w-full max-w-2xl rounded-xl bg-white p-4"
        >
          <div class="flex items-center justify-between gap-3">
            <DialogTitle class="truncate font-medium text-slate-900">{{
              opened.filename
            }}</DialogTitle>
            <button
              type="button"
              class="min-h-11 px-3 text-slate-900"
              @click="opened = undefined"
            >
              Close
            </button>
          </div>
          <img
            :src="previewUrls[opened.id]"
            :alt="opened.filename"
            class="mx-auto max-h-[70dvh] object-contain"
          />
        </DialogPanel>
      </div>
    </Dialog>
    <p v-if="attachments.length === 0" class="text-sm text-slate-500">
      <FieldIcon name="empty" /> No attachments yet.
    </p>
  </div>
</template>
