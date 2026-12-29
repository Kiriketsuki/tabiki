<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'

defineProps<{ label: string }>()
const frame = useTemplateRef('frame')
const words = useTemplateRef('words')
const scrolls = ref(false)
let resize: ResizeObserver | undefined

// A person who uses keys needs a stop here only when some words are out of sight.
onMounted(() => {
  const box = frame.value
  if (!box || !words.value || typeof ResizeObserver === 'undefined') return
  resize = new ResizeObserver(() => {
    scrolls.value = box.scrollHeight > box.clientHeight + 1
  })
  resize.observe(box)
  resize.observe(words.value)
})
onBeforeUnmount(() => resize?.disconnect())
</script>

<template>
  <div
    ref="frame"
    class="paper-notices"
    :role="scrolls ? 'region' : undefined"
    :aria-label="scrolls ? label : undefined"
    :tabindex="scrolls ? 0 : undefined"
  >
    <div ref="words"><slot /></div>
  </div>
</template>
