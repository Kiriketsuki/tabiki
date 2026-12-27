<script setup lang="ts">
import { ref } from 'vue'
import type { PersistedBookingAttachment } from '@/domains/booking/models/persisted'

const props = withDefaults(
  defineProps<{
    kind: PersistedBookingAttachment['kind']
    label?: string
    accept?: string
    capture?: 'user' | 'environment'
  }>(),
  {
    label: 'Attach File',
    accept: '*/*',
    capture: undefined,
  },
)

const emit = defineEmits<{
  select: [file: File]
}>()

const inputRef = ref<HTMLInputElement | null>(null)

function handleFilePick(event: Event): void {
  const files = (event.target as HTMLInputElement).files
  if (!files || files.length === 0) return
  emit('select', files[0])
  ;(event.target as HTMLInputElement).value = ''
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
    />

    <button
      type="button"
      class="rounded-xl px-4 py-2 text-sm font-medium"
      :class="
        props.kind === 'photo'
          ? 'bg-accent-primary text-on-accent'
          : 'border border-ink-dim text-ink'
      "
      @click="inputRef?.click()"
    >
      {{ props.label }}
    </button>
  </div>
</template>
