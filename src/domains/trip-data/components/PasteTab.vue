<script setup lang="ts">
import { ref, onUnmounted } from 'vue'
import { adaptPaste } from '../adapters/paste-adapter'
import { tripReadError } from '../adapters/read-trip-files'
import type { ImportFileError } from '../types/import-types'
import ImportErrors from './ImportErrors.vue'

const emit = defineEmits<{
  data: [result: Map<string, string> | null]
}>()

const content = ref('')
const readError = ref<ImportFileError | null>(null)
let debounceTimer: ReturnType<typeof setTimeout> | null = null

function onInput(event: Event) {
  const value = (event.target as HTMLTextAreaElement).value
  content.value = value
  readError.value = null
  emit('data', null)

  if (debounceTimer !== null) {
    clearTimeout(debounceTimer)
  }

  debounceTimer = setTimeout(() => {
    try {
      const files = adaptPaste(value)
      if (value.trim()) emit('data', files)
    } catch (error) {
      readError.value = tripReadError(error, 'Tabiki could not read this text.')
    }
  }, 300)
}

onUnmounted(() => {
  if (debounceTimer !== null) clearTimeout(debounceTimer)
})
</script>

<template>
  <div class="paste-tab">
    <textarea
      :value="content"
      aria-label="Text of a trip file (.trkip)"
      placeholder="Paste the text of a trip file (.trkip) here"
      @input="onInput"
    />
    <small>{{ content.length }} letters</small>
    <ImportErrors v-if="readError" :errors="[readError]" />
  </div>
</template>

<style scoped>
.paste-tab {
  display: grid;
  gap: var(--paper-unit);
}

.paste-tab textarea {
  inline-size: 100%;
  min-block-size: calc(5 * var(--paper-hit));
  padding: var(--paper-gap);
  resize: vertical;
  border: var(--paper-line);
  border-color: var(--paper-quiet);
  background: var(--paper-bg);
  color: var(--paper-ink);
}

.paste-tab textarea::placeholder {
  color: var(--paper-quiet);
}

.paste-tab small {
  text-align: end;
}
</style>
