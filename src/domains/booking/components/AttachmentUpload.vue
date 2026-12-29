<script lang="ts">
import { isPhoneApp } from '@/shared/phone-app'
import { logger } from '@/shared/logger'

// Both buttons can offer the camera on an iPhone. A second choice can start
// while the first file still needs its last bytes.
let choices = 0
function beginChoice() {
  if (!isPhoneApp()) return
  choices++
  return async () => {
    if (--choices) return
    try {
      const { tripFiles } =
        await import('@/domains/booking/services/phone-files')
      if (!choices) await tripFiles.clearCamera()
    } catch {
      // The phone tries again at the next start and when it deletes all trips.
      logger.error('[camera] The phone could not remove the temporary photo.')
    }
  }
}
</script>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { PaperButton } from '@/shared/ui/paper'
import type { BookingAttachmentKind } from '@/domains/booking/models/persisted'

const props = defineProps<{
  kind: BookingAttachmentKind
  label: string
  accept: string
  capture?: 'user' | 'environment'
  save: (kind: BookingAttachmentKind, file: File) => Promise<void>
}>()

const inputRef = ref<HTMLInputElement | null>(null)
let release: ReturnType<typeof beginChoice>
onBeforeUnmount(() => void release?.())

function choose() {
  release ??= beginChoice()
  inputRef.value?.click()
}

async function handleFilePick(event: Event) {
  const input = event.target as HTMLInputElement
  const file = event.type === 'change' ? input.files?.[0] : undefined
  input.value = ''
  const done = release ?? beginChoice()
  release = undefined
  try {
    if (file) await props.save(props.kind, file)
  } finally {
    await done?.()
  }
}
</script>

<template>
  <div>
    <input
      ref="inputRef"
      type="file"
      :accept="props.accept"
      :capture="props.capture"
      class="hidden"
      @change="handleFilePick"
      @cancel="handleFilePick"
    />

    <PaperButton class="upload" @click="choose">
      {{ props.label }}
    </PaperButton>
  </div>
</template>

<style scoped>
.upload {
  inline-size: 100%;
}
</style>
