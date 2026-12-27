<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref } from 'vue'
import { unzipSync } from 'fflate'
import { adaptFiles } from '../adapters/file-adapter'

const emit = defineEmits<{
  data: [result: Map<string, string> | null]
}>()

const fileInputRef = ref<HTMLInputElement | null>(null)
const selectedFileName = ref<string | null>(null)
const selectedFileSize = ref<number | null>(null)
const errorMessage = ref<string | null>(null)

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

function isTrkipFile(name: string): boolean {
  return name.endsWith('.trkip') || name.endsWith('.trkip.md')
}

async function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  selectedFileName.value = file.name
  selectedFileSize.value = file.size
  errorMessage.value = null

  const ext = getExtension(file.name)

  if (ext === '.trkip' || ext === '.trkip.md') {
    const content = await readAsText(file)
    const result = adaptFiles([{ name: file.name, content }])
    emit('data', result)
    return
  }

  if (ext === '.zip') {
    const buffer = await readAsArrayBuffer(file)
    const uint8 = new Uint8Array(buffer)
    const unzipped = unzipSync(uint8)
    const decoder = new TextDecoder('utf-8')
    const files = Object.entries(unzipped)
      .filter(([name]) => isTrkipFile(name))
      .map(([name, data]) => ({ name, content: decoder.decode(data) }))
    const result = adaptFiles(files)
    emit('data', result)
    return
  }

  errorMessage.value = `Unsupported file type: ${ext || '(none)'}. Expected .trkip or .zip`
  emit('data', null)

  // reset so same file can be re-selected after error
  input.value = ''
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
        errorMessage
          ? 'border-[var(--color-accent-danger)] bg-[var(--color-surface)]'
          : 'border-[var(--color-border)] bg-[var(--color-surface)] hover:border-[var(--color-accent-primary)]'
      "
      @click="triggerFileInput"
    >
      <!-- Upload icon -->
      <FieldIcon
        name="upload"
        width="40"
        height="40"
        :style="{
          color: errorMessage
            ? 'var(--color-accent-danger)'
            : 'var(--color-ink-dim)',
        }"
      />

      <div class="flex flex-col items-center gap-1">
        <span
          class="font-medium"
          :style="{
            color: errorMessage
              ? 'var(--color-accent-danger)'
              : 'var(--color-ink)',
            fontFamily: 'var(--font-body)',
            fontSize: 'var(--text-sm)',
          }"
        >
          Choose files
        </span>
        <span
          style="
            font-size: var(--text-xs);
            color: var(--color-ink-dim);
            font-family: var(--font-body);
          "
        >
          .trkip, .trkip.md, or .zip
        </span>
      </div>
    </button>

    <!-- File info -->
    <div
      v-if="selectedFileName && !errorMessage"
      class="flex items-center gap-2 rounded-[var(--radius-paper)] px-3 py-2"
      style="
        background: var(--color-surface);
        border: 1px solid var(--color-border);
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

    <!-- Error message -->
    <p
      v-if="errorMessage"
      style="
        font-size: var(--text-sm);
        color: var(--color-accent-danger);
        font-family: var(--font-body);
      "
    >
      {{ errorMessage }}
    </p>
  </div>
</template>
