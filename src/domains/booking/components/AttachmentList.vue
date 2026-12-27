<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { onUnmounted, ref, watch } from 'vue'
import type { PersistedBookingAttachment } from '@/domains/booking/models/persisted'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'

const props = defineProps<{
  attachments: readonly PersistedBookingAttachment[]
}>()

const emit = defineEmits<{
  delete: [attachmentId: string]
  open: [attachment: PersistedBookingAttachment]
}>()

const attachmentService = new AttachmentService()
const previewUrls = ref<Record<string, string>>({})

async function loadPreviews(): Promise<void> {
  const next: Record<string, string> = {}

  for (const attachment of props.attachments) {
    if (attachment.kind !== 'photo') continue
    try {
      next[attachment.id] = await attachmentService.createObjectUrl(
        attachment.file_path,
      )
    } catch {
      // Skip broken previews and keep the list functional.
    }
  }

  for (const url of Object.values(previewUrls.value)) {
    URL.revokeObjectURL(url)
  }
  previewUrls.value = next
}

watch(
  () => props.attachments,
  () => {
    void loadPreviews()
  },
  { immediate: true },
)

onUnmounted(() => {
  for (const url of Object.values(previewUrls.value)) {
    URL.revokeObjectURL(url)
  }
})

function openAttachment(attachment: PersistedBookingAttachment): void {
  emit('open', attachment)
}
</script>

<template>
  <div class="space-y-3">
    <div
      v-for="attachment in attachments"
      :key="attachment.id"
      class="flex items-center gap-3 rounded-xl border border-border px-3 py-3"
    >
      <div
        class="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-bg text-ink-dim"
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

      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-medium text-ink">
          {{ attachment.filename }}
        </p>
        <p class="text-xs text-ink-dim">
          {{ attachment.mime_type }} · {{ attachment.size_bytes }} bytes
        </p>
      </div>

      <div class="flex gap-2">
        <button
          type="button"
          class="rounded-lg border border-ink-dim px-3 py-2 text-sm text-ink"
          @click="openAttachment(attachment)"
        >
          Open
        </button>
        <button
          type="button"
          class="rounded-lg border border-ink-dim px-3 py-2 text-sm text-accent-danger"
          @click="emit('delete', attachment.id)"
        >
          <FieldIcon name="delete" /> Delete
        </button>
      </div>
    </div>

    <p v-if="attachments.length === 0" class="text-sm text-ink-dim">
      <FieldIcon name="empty" /> No attachments yet.
    </p>
  </div>
</template>
