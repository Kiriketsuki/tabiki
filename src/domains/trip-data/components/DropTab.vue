<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref } from 'vue'
import { adaptFolder } from '../adapters/folder-adapter'
import { isTripEntry } from '../adapters/trip-entry'
import { plainReason } from '../services/plain-error'
import ImportErrors from './ImportErrors.vue'
import type { ImportFileError } from '../types/import-types'

const emit = defineEmits<{
  data: [result: Map<string, string> | null]
}>()

const isDragOver = ref(false)
const droppedFileCount = ref<number | null>(null)
const warningMessage = ref<string | null>(null)
const readError = ref<ImportFileError | null>(null)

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
  droppedFileCount.value = null
  readError.value = null

  const items = event.dataTransfer?.items
  if (!items) return

  try {
    await readDrop(items)
  } catch (e: unknown) {
    readError.value = {
      error: plainReason(e, 'Tabiki could not open the folder.'),
    }
    emit('data', null)
  }
}

async function readDrop(items: DataTransferItemList) {
  const filesMap = new Map<string, string>()

  // The browser clears the live item list when the drop handler yields.
  // Loose files can have no filesystem entry, or one with no readable path.
  const dropped = Array.from(items, (item) => {
    const entry = item.webkitGetAsEntry?.()
    return entry?.isDirectory ? entry : (item.getAsFile() ?? entry)
  })

  for (const entry of dropped) {
    if (!entry) continue
    if (entry instanceof File) {
      if (isTripEntry(entry.name)) filesMap.set(entry.name, await entry.text())
    } else if (entry.isDirectory) {
      const dirMap = await readDirectory(entry as FileSystemDirectoryEntry)
      for (const [path, content] of dirMap) {
        filesMap.set(path, content)
      }
    } else if (entry.isFile && isTripEntry(entry.name)) {
      const content = await readFileEntry(entry as FileSystemFileEntry)
      filesMap.set(entry.name, content)
    }
  }

  if (filesMap.size === 0) {
    warningMessage.value = 'This folder holds no trip file (.trkip).'
    emit('data', null)
    return
  }

  const result = adaptFolder(filesMap)
  droppedFileCount.value = result.size
  emit('data', result)
}

async function readDirectory(
  entry: FileSystemDirectoryEntry,
  basePath = '',
): Promise<Map<string, string>> {
  const result = new Map<string, string>()
  const entries = await readDirEntries(entry)

  for (const child of entries) {
    const relativePath = basePath ? `${basePath}/${child.name}` : child.name

    if (child.isDirectory) {
      const nested = await readDirectory(
        child as FileSystemDirectoryEntry,
        relativePath,
      )
      for (const [path, content] of nested) {
        result.set(path, content)
      }
    } else if (child.isFile && isTripEntry(relativePath)) {
      const content = await readFileEntry(child as FileSystemFileEntry)
      result.set(relativePath, content)
    }
  }

  return result
}

function readDirEntries(
  dir: FileSystemDirectoryEntry,
): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => {
    const reader = dir.createReader()
    const allEntries: FileSystemEntry[] = []

    function readBatch() {
      reader.readEntries((batch) => {
        if (batch.length === 0) {
          resolve(allEntries)
        } else {
          allEntries.push(...batch)
          readBatch()
        }
      }, reject)
    }

    readBatch()
  })
}

function readFileEntry(entry: FileSystemFileEntry): Promise<string> {
  return new Promise((resolve, reject) => {
    entry.file(
      (file) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = () =>
          reject(reader.error ?? new Error('FileReader failed'))
        reader.readAsText(file)
      },
      (err) =>
        reject(
          err instanceof Error ? err : new Error('Failed to read file entry'),
        ),
    )
  })
}
</script>

<template>
  <div
    class="flex flex-col items-center justify-center gap-3 rounded-[var(--radius-paper)] border-2 border-dashed transition-colors"
    style="min-height: 300px"
    :style="{
      borderColor: isDragOver
        ? 'var(--color-accent-primary)'
        : 'var(--color-edge)',
      background: isDragOver
        ? 'oklch(from var(--color-accent-primary) l c h / 0.05)'
        : 'var(--color-surface)',
    }"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <!-- Folder icon -->
    <FieldIcon
      name="folder"
      width="40"
      height="40"
      :style="{
        color: isDragOver
          ? 'var(--color-accent-primary)'
          : 'var(--color-ink-dim)',
      }"
    />

    <div class="flex flex-col items-center gap-1 text-center">
      <span
        class="font-medium"
        :style="{
          fontFamily: 'var(--font-body)',
          fontSize: 'var(--text-sm)',
          color: isDragOver
            ? 'var(--color-accent-primary)'
            : 'var(--color-ink)',
        }"
      >
        Drop a folder here
      </span>
      <span
        style="
          font-size: var(--text-xs);
          color: var(--color-ink-dim);
          font-family: var(--font-body);
        "
      >
        Tabiki takes the trip files (.trkip) from it
      </span>
    </div>

    <!-- Success state -->
    <div v-if="droppedFileCount !== null" class="flex items-center gap-2">
      <FieldIcon
        name="check"
        width="16"
        height="16"
        style="color: var(--color-accent-success)"
      />
      <span
        style="
          font-size: var(--text-sm);
          color: var(--color-accent-success);
          font-family: var(--font-body);
        "
      >
        {{ droppedFileCount }}
        {{ droppedFileCount === 1 ? 'file' : 'files' }} found
      </span>
    </div>

    <!-- Warning state -->
    <p
      v-if="warningMessage"
      style="
        font-size: var(--text-sm);
        color: var(--color-accent-danger);
        font-family: var(--font-body);
      "
    >
      {{ warningMessage }}
    </p>

    <ImportErrors
      v-if="readError"
      class="mx-4"
      :errors="[readError]"
      advice="Correct the folder. Then drop the folder again."
    />
  </div>
</template>
