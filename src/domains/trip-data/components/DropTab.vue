<script setup lang="ts">
import { ref } from 'vue'
import { adaptFolder } from '../adapters/folder-adapter'

const emit = defineEmits<{
  data: [result: Map<string, string> | null]
}>()

const isDragOver = ref(false)
const droppedFileCount = ref<number | null>(null)
const warningMessage = ref<string | null>(null)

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

  const items = event.dataTransfer?.items
  if (!items) return

  const filesMap = new Map<string, string>()

  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    const entry = item.webkitGetAsEntry()
    if (!entry) continue

    if (entry.isDirectory) {
      const dirMap = await readDirectory(entry as FileSystemDirectoryEntry)
      for (const [path, content] of dirMap) {
        filesMap.set(path, content)
      }
    } else if (entry.isFile && isTrkipFile(entry.name)) {
      const content = await readFileEntry(entry as FileSystemFileEntry)
      filesMap.set(entry.name, content)
    }
  }

  if (filesMap.size === 0) {
    warningMessage.value = 'No .trkip files found in the dropped folder'
    emit('data', null)
    return
  }

  droppedFileCount.value = filesMap.size
  const result = adaptFolder(filesMap)
  emit('data', result)
}

function isTrkipFile(name: string): boolean {
  return name.endsWith('.trkip') || name.endsWith('.trkip.md')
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
    } else if (child.isFile && isTrkipFile(child.name)) {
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
        : 'var(--color-border)',
      background: isDragOver
        ? 'oklch(from var(--color-accent-primary) l c h / 0.05)'
        : 'var(--color-surface)',
    }"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <!-- Folder icon -->
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="40"
      height="40"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      :style="{
        color: isDragOver
          ? 'var(--color-accent-primary)'
          : 'var(--color-ink-dim)',
      }"
    >
      <path
        d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"
      />
    </svg>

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
        .trkip and .trkip.md files will be imported
      </span>
    </div>

    <!-- Success state -->
    <div v-if="droppedFileCount !== null" class="flex items-center gap-2">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        style="color: var(--color-accent-success)"
      >
        <polyline points="20 6 9 17 4 12" />
      </svg>
      <span
        style="
          font-size: var(--text-sm);
          color: var(--color-accent-success);
          font-family: var(--font-body);
        "
      >
        Dropped {{ droppedFileCount }}
        {{ droppedFileCount === 1 ? 'file' : 'files' }}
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
  </div>
</template>
