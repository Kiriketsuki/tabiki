<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import { ref } from 'vue'
import { unzipSync } from 'fflate'
import { adaptFiles } from '../adapters/file-adapter'
import { isTripEntry } from '../adapters/trip-entry'
import { PlainError, plainReason } from '../services/plain-error'
import ImportErrors from './ImportErrors.vue'
import type { ImportFileError } from '../types/import-types'

const emit = defineEmits<{
  data: [result: Map<string, string> | null]
}>()

const fileInputRef = ref<HTMLInputElement | null>(null)
const selectedFileName = ref<string | null>(null)
const selectedFileSize = ref<number | null>(null)
const readError = ref<ImportFileError | null>(null)

function triggerFileInput() {
  fileInputRef.value?.click()
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function getExtension(filename: string): string {
  if (filename.endsWith('.trkip.md')) return '.trkip.md'
  const dot = filename.lastIndexOf('.')
  return dot >= 0 ? filename.slice(dot) : ''
}

async function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  selectedFileName.value = file.name
  selectedFileSize.value = file.size
  readError.value = null
  // An empty value lets the user choose the same file again after a correction.
  input.value = ''

  try {
    emit('data', await readTripFiles(file))
  } catch (e: unknown) {
    readError.value = {
      file: file.name,
      error: plainReason(e, 'Tabiki could not open the file.'),
    }
    emit('data', null)
  }
}

async function readTripFiles(file: File): Promise<Map<string, string>> {
  const ext = getExtension(file.name)

  if (ext === '.trkip' || ext === '.trkip.md') {
    const content = await readAsText(file)
    return adaptFiles([{ name: file.name, content }])
  }

  if (ext === '.zip') {
    const unzipped = unzip(new Uint8Array(await readAsArrayBuffer(file)))
    const decoder = new TextDecoder('utf-8')
    const files = Object.entries(unzipped)
      .filter(([name]) => isTripEntry(name))
      .map(([name, data]) => ({ name, content: decoder.decode(data) }))
    return adaptFiles(files)
  }

  throw new PlainError('Tabiki cannot read this kind of file.')
}

function unzip(bytes: Uint8Array): Record<string, Uint8Array> {
  try {
    return unzipSync(bytes)
  } catch {
    throw new PlainError('The ZIP file is damaged.')
  }
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () =>
      reject(reader.error ?? new Error('FileReader failed'))
    reader.readAsText(file)
  })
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
      accept=".trkip,.trkip.md,.zip"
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
