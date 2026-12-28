<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref } from 'vue'
import { readDrop } from '../adapters/read-drop'
import { tripReadError } from '../adapters/read-trip-files'
import ImportErrors from './ImportErrors.vue'
import type { ImportFileError } from '../types/import-types'

const emit = defineEmits<{
  data: [result: Map<string, string> | null]
}>()

const isDragOver = ref(false)
const droppedFileCount = ref<number | null>(null)
const warningMessage = ref<string | null>(null)
const readError = ref<ImportFileError | null>(null)
let selection = 0

function onDragOver(event: DragEvent) {
  event.preventDefault()
  isDragOver.value = true
}

function onDragLeave() {
  isDragOver.value = false
}

async function onDrop(event: DragEvent) {
  event.preventDefault()
  isDragOver.value = false
  warningMessage.value = null
  const current = ++selection
  // A previous selection cannot go on to the preview during this read.
  if (droppedFileCount.value !== null) emit('data', null)
  droppedFileCount.value = null
  readError.value = null

  const items = event.dataTransfer?.items
  if (!items) return
  try {
    const files = await readDrop(items)
    if (selection !== current) return
    if (!files.size) {
      warningMessage.value = 'This folder holds no trip file (.trkip).'
      emit('data', null)
      return
    }
    droppedFileCount.value = files.size
    emit('data', files)
  } catch (error) {
    if (selection !== current) return
    readError.value = tripReadError(error, 'Tabiki could not open the folder.')
    emit('data', null)
  }
}
</script>

<template>
  <div
    class="drop-tab"
    :data-over="isDragOver || undefined"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <FieldIcon name="folder" />
    <p>Drop a folder here</p>
    <small>Tabiki takes the trip files (.trkip) from it</small>

    <p v-if="droppedFileCount !== null" class="drop-tab__found">
      <FieldIcon name="check" />
      {{ droppedFileCount }}
      {{ droppedFileCount === 1 ? 'file' : 'files' }} found
    </p>
    <p v-if="warningMessage" class="drop-tab__warning">
      {{ warningMessage }}
    </p>

    <ImportErrors
      v-if="readError"
      :errors="[readError]"
      advice="Correct the folder. Then drop the folder again."
    />
  </div>
</template>

<style scoped>
.drop-tab {
  display: grid;
  align-content: center;
  justify-items: center;
  gap: var(--paper-unit);
  min-block-size: calc(5 * var(--paper-hit));
  padding: var(--paper-margin);
  border: var(--paper-fold);
}

.drop-tab[data-over] {
  background: var(--paper-panel);
}

.drop-tab svg {
  inline-size: var(--paper-section);
  block-size: var(--paper-section);
}

.drop-tab__found {
  display: flex;
  gap: var(--paper-gap);
  font-weight: 700;
}

.drop-tab__warning {
  color: var(--paper-pen);
}
</style>
