<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'

const props = defineProps<{ path: string; filename: string }>()
const service = new AttachmentService()
const container = ref<HTMLElement>()
const visible = ref(false)
const preview = ref<string>()
let observer: IntersectionObserver | undefined

onMounted(() => {
  if (!container.value || !globalThis.IntersectionObserver) return
  observer = new IntersectionObserver((entries) => {
    visible.value = entries[entries.length - 1].isIntersecting
  })
  observer.observe(container.value)
})
onUnmounted(() => observer?.disconnect())

watch([visible, () => props.path], async ([show, path], _, onCleanup) => {
  if (!show) return
  let active = true
  onCleanup(() => {
    active = false
    if (preview.value) service.revokeObjectUrl(preview.value)
    preview.value = undefined
  })
  try {
    const url = await service.createObjectUrl(path)
    if (active) preview.value = url
    else service.revokeObjectUrl(url)
  } catch {
    // A missing thumbnail must not prevent opening the original.
  }
})
</script>

<template>
  <div ref="container" class="flex h-full w-full items-center justify-center">
    <img
      v-if="preview"
      :src="preview"
      :alt="filename"
      class="h-full w-full object-cover"
    />
    <FieldIcon v-else name="cover" />
  </div>
</template>
