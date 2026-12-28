<script setup lang="ts">
import { PaperButton } from '@/shared/ui/paper'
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

const picker = ref<HTMLInputElement>()
let lastChoice = 0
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

function onDrop(event: DragEvent) {
  event.preventDefault()
  isDragOver.value = false
  const items = event.dataTransfer?.items
  if (items) void readFolder(readDrop(items))
}

function chooseFolder(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  if (!files.length) return
  input.value = ''
  void readFolder(readChoice(files))
}

async function readChoice(files: File[]) {
  const result = new Map<string, string>()
  for (const file of files) {
    // A drop starts inside the folder. The picker includes the folder name.
    const path = file.webkitRelativePath?.replace(/^[^/]+\//, '') || file.name
    if (isTripEntry(path)) result.set(path, await file.text())
  }
  return result
}

async function readFolder(files: Promise<Map<string, string>>) {
  const choice = ++lastChoice
  if (droppedFileCount.value !== null) emit('data', null)
  warningMessage.value = null
  droppedFileCount.value = null
  readError.value = null
  try {
    const entries = await files
    if (choice !== lastChoice) return
    if (!entries.size) {
      warningMessage.value = 'This folder holds no trip file (.trkip).'
      emit('data', null)
      return
    }
    const result = adaptFolder(entries)
    droppedFileCount.value = result.size
    emit('data', result)
  } catch (e: unknown) {
    if (choice !== lastChoice) return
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

  return filesMap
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
    class="drop-tab"
    :data-over="isDragOver || undefined"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <input
      ref="picker"
      type="file"
      webkitdirectory
      multiple
      hidden
      @change="chooseFolder"
    />
    <PaperButton @click="picker?.click()">
      <FieldIcon name="folder" />
      Choose a folder
    </PaperButton>
    <p>Drop a folder here</p>
    <small>Tabiki takes the trip files (.trkip) from it</small>

    <div role="status" aria-atomic="true">
      <p v-if="droppedFileCount !== null" class="drop-tab__found">
        <FieldIcon name="check" />
        {{ droppedFileCount }}
        {{ droppedFileCount === 1 ? 'file' : 'files' }} found
      </p>
      <p v-if="warningMessage" class="drop-tab__warning">
        {{ warningMessage }}
      </p>
    </div>

    <ImportErrors
      v-if="readError"
      :errors="[readError]"
      advice="Correct the folder. Then choose or drop the folder again."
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
