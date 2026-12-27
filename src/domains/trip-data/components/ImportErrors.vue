<script setup lang="ts">
import type { ImportFileError } from '@/domains/trip-data/types/import-types'

defineProps<{ errors: readonly ImportFileError[] }>()

const PLAIN_NAMES: Record<string, string> = {
  'input.trkip': 'Pasted text',
  folder: 'Your files',
}

function place({ file, line }: ImportFileError): string {
  const name = PLAIN_NAMES[file] ?? file
  return line === undefined ? name : `${name}, line ${line}`
}
</script>

<template>
  <div
    role="alert"
    class="mt-4 p-4"
    style="
      border: 1px solid var(--color-accent-danger);
      border-radius: var(--radius-paper);
      background: var(--color-surface);
      font-family: var(--font-body);
      font-size: var(--text-sm);
      color: var(--color-ink);
      overflow-wrap: anywhere;
    "
  >
    <p class="font-semibold" style="color: var(--color-accent-danger)">
      Tabiki cannot read your trip.
    </p>
    <ul class="mt-2 flex flex-col gap-2">
      <li v-for="(item, index) in errors" :key="index">
        <span style="font-family: var(--font-mono)">{{ place(item) }}</span>
        <span class="block" style="color: var(--color-ink-dim)">
          {{ item.error }}
        </span>
      </li>
    </ul>
    <p class="mt-2">
      Correct the file in a text editor. Then choose the file again. If the line
      holds a name with symbols, put quotes around the name.
    </p>
  </div>
</template>
