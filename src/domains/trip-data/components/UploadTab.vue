<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import { ref } from 'vue'
import { phoneKind } from '@/domains/today/maps-link'
import { phonePlatform } from '@/shared/phone-app'
import { TripSize } from '@/lib/trkip-format/trip-size'
import { adaptFiles } from '../adapters/file-adapter'
import { isTripEntry } from '../adapters/trip-entry'
import {
  readAsText,
  readTripZip,
  tripReadError,
} from '../adapters/read-trip-files'
import { PlainError } from '../services/plain-error'
import ImportErrors from './ImportErrors.vue'
import type { ImportFileError } from '../types/import-types'

const emit = defineEmits<{
  data: [result: Map<string, string> | null]
}>()

const fileInputRef = ref<HTMLInputElement | null>(null)
const selectedFileName = ref<string | null>(null)
const selectedFileSize = ref<number | null>(null)
const readError = ref<ImportFileError | null>(null)
let selection = 0

// Android can reduce the extensions to ZIP alone. An empty list on iPhone
// offers the camera, so ask Files for documents. readTripFiles checks the name.
function tripFileTypes(): string | undefined {
  const app = phonePlatform()
  if (app === 'android') return
  const types = '.trkip,.trkip.md,.zip'
  if (
    app === 'ios' ||
    phoneKind(navigator.userAgent, navigator.maxTouchPoints) === 'iphone'
  )
    return types + ',application/octet-stream'
  return types
}

function triggerFileInput() {
  fileInputRef.value?.click()
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

async function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  const current = ++selection
  selectedFileName.value = file.name
  selectedFileSize.value = file.size
  readError.value = null
  // An empty value lets the user choose the same file again after a correction.
  input.value = ''

  try {
    const files = await readTripFiles(file)
    if (selection === current) emit('data', files)
  } catch (e: unknown) {
    if (selection !== current) return
    readError.value = tripReadError(
      e,
      'Tabiki could not open the file.',
      file.name,
    )
    emit('data', null)
  }
}

async function readTripFiles(file: File): Promise<Map<string, string>> {
  if (isTripEntry(file.name)) {
    new TripSize().add(file.size)
    const content = await readAsText(file)
    return adaptFiles([{ name: file.name, content }])
  }

  if (file.name.endsWith('.zip')) {
    return readTripZip(new Uint8Array(await readAsArrayBuffer(file)))
  }

  throw new PlainError('Tabiki cannot read this kind of file.')
}

function readAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () =>
      reject(reader.error ?? new Error('FileReader failed'))
    reader.readAsArrayBuffer(file)
  })
}
</script>

<template>
  <div class="upload-tab">
    <input
      ref="fileInputRef"
      type="file"
      :accept="tripFileTypes()"
      class="hidden"
      @change="onFileChange"
    />

    <PaperButton
      kind="primary"
      aria-describedby="upload-kinds"
      @click="triggerFileInput"
    >
      <FieldIcon name="upload" /> Choose a file
    </PaperButton>
    <small id="upload-kinds">Trip file (.trkip) or ZIP file</small>

    <p v-if="selectedFileName && !readError" class="upload-tab__file">
      <FieldIcon name="check" />
      <bdi>{{ selectedFileName }}</bdi>
      <small v-if="selectedFileSize !== null">
        {{ formatBytes(selectedFileSize) }}
      </small>
    </p>

    <ImportErrors
      v-if="readError"
      :errors="[readError]"
      advice="Choose a trip file (.trkip), or make the ZIP file again. Then add your trip."
    />
  </div>
</template>

<style scoped>
.upload-tab {
  display: grid;
  gap: var(--paper-gap);
}

.upload-tab__file {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--paper-gap);
}

.upload-tab__file svg {
  inline-size: var(--paper-section);
  block-size: var(--paper-section);
}
</style>
