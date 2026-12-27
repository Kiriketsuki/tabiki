<script setup lang="ts">
import { ref, onUnmounted } from 'vue'
import { adaptPaste } from '../adapters/paste-adapter'

const emit = defineEmits<{
  data: [result: Map<string, string> | null]
}>()

const content = ref('')
let debounceTimer: ReturnType<typeof setTimeout> | null = null

function onInput(event: Event) {
  const value = (event.target as HTMLTextAreaElement).value
  content.value = value

  if (debounceTimer !== null) {
    clearTimeout(debounceTimer)
  }

  debounceTimer = setTimeout(() => {
    if (value.trim().length === 0) {
      emit('data', null)
    } else {
      emit('data', adaptPaste(value))
    }
  }, 300)
}

onUnmounted(() => {
  if (debounceTimer !== null) clearTimeout(debounceTimer)
})
</script>

<template>
  <div class="relative flex flex-col gap-2">
    <textarea
      :value="content"
      placeholder="Paste the text of a trip file (.trkip) here"
      class="w-full resize-y rounded-[var(--radius-paper)] border border-[var(--color-edge)] bg-[var(--color-surface)] p-3 font-mono text-[var(--text-base)] text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-accent-primary)] placeholder:text-[var(--color-ink-dim)]"
      style="min-height: 300px; font-family: var(--font-mono)"
      @input="onInput"
    />
    <span
      class="absolute bottom-3 right-3 select-none text-[var(--color-ink-dim)]"
      style="font-size: var(--text-xs)"
    >
      {{ content.length }} letters
    </span>
  </div>
</template>
