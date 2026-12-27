<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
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
  <div class="flex flex-col gap-3">
    <input
      ref="fileInputRef"
      type="file"
      accept=".trkip,.trkip.md,.zip"
      class="hidden"
      @change="onFileChange"
    />

    <button
      type="button"
      class="flex min-h-[300px] w-full flex-col items-center justify-center gap-3 rounded-[var(--radius-paper)] border-2 border-dashed transition-colors"
      :class="
        readError
          ? 'border-[var(--color-accent-danger)] bg-[var(--color-surface)]'
          : 'border-[var(--color-edge)] bg-[var(--color-surface)] hover:border-[var(--color-accent-primary)]'
      "
      @click="triggerFileInput"
    >
      <!-- Upload icon -->
      <FieldIcon
        name="upload"
        width="40"
        height="40"
        :style="{
          color: readError
            ? 'var(--color-accent-danger)'
            : 'var(--color-ink-dim)',
        }"
      />

      <div class="flex flex-col items-center gap-1">
        <span
          class="font-medium"
          :style="{
            color: readError
              ? 'var(--color-accent-danger)'
              : 'var(--color-ink)',
            fontFamily: 'var(--font-body)',
            fontSize: 'var(--text-sm)',
          }"
        >
          Choose a file
        </span>
        <span
          style="
            font-size: var(--text-xs);
            color: var(--color-ink-dim);
            font-family: var(--font-body);
          "
        >
          Trip file (.trkip) or ZIP file
        </span>
      </div>
    </button>

    <!-- File info -->
    <div
      v-if="selectedFileName && !readError"
      class="flex items-center gap-2 rounded-[var(--radius-paper)] px-3 py-2"
      style="
        background: var(--color-surface);
        border: 1px solid var(--color-edge);
      "
    >
      <FieldIcon
        name="check"
        width="16"
        height="16"
        style="color: var(--color-accent-success); flex-shrink: 0"
      />
      <span
        style="
          font-size: var(--text-sm);
          color: var(--color-ink);
          font-family: var(--font-body);
        "
      >
        {{ selectedFileName }}
      </span>
      <span
        v-if="selectedFileSize !== null"
        style="
          font-size: var(--text-xs);
          color: var(--color-ink-dim);
          font-family: var(--font-body);
          margin-left: auto;
        "
      >
        {{ formatBytes(selectedFileSize) }}
      </span>
    </div>

    <ImportErrors
      v-if="readError"
      :errors="[readError]"
      advice="Choose a trip file (.trkip), or make the ZIP file again. Then add your trip."
    />
  </div>
</template>
