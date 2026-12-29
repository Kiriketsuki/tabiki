<script lang="ts">
import { ref } from 'vue'
import { isPhoneApp } from '@/shared/phone-app'
import { logger } from '@/shared/logger'

// Both buttons can offer the camera. The phone has only one picker, but an
// earlier save can still be reading its file when the next picker opens.
let picker: HTMLInputElement | null = null
let saves = 0
const clearing = ref(false)

async function clearWhenFree() {
  if (picker || saves || clearing.value) return
  clearing.value = true
  try {
    const { tripFiles } = await import('@/domains/booking/services/phone-files')
    await tripFiles.clearCamera()
  } catch {
    // The phone tries again at the next start and when it deletes all trips.
    logger.error('[camera] The phone could not remove the temporary photo.')
  } finally {
    clearing.value = false
  }
}

function forgetPicker() {
  picker = null
  window.removeEventListener('tabikiFileCancelled', cancelPicker)
}

function cancelPicker() {
  if (!picker) return
  forgetPicker()
  void clearWhenFree()
}
</script>

<script setup lang="ts">
import { onBeforeUnmount } from 'vue'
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

function cancel() {
  if (picker === inputRef.value) cancelPicker()
}
onBeforeUnmount(cancel)

function choose() {
  const input = inputRef.value
  if (!input || clearing.value) return
  if (isPhoneApp()) {
    // A new choice replaces a picker that closed without a browser event.
    picker = input
    window.addEventListener('tabikiFileCancelled', cancelPicker)
  }
  input.click()
}

async function handleFilePick(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return cancel()
  if (!isPhoneApp()) return props.save(props.kind, file)
  if (picker === input) forgetPicker()
  saves++
  try {
    await props.save(props.kind, file)
  } finally {
    saves--
    await clearWhenFree()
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
      :disabled="clearing"
      class="hidden"
      @change="handleFilePick"
      @cancel="cancel"
    />

    <PaperButton class="upload" :disabled="clearing" @click="choose">
      {{ props.label }}
    </PaperButton>
  </div>
</template>

<style scoped>
.upload {
  inline-size: 100%;
}
</style>
