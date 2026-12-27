<script setup lang="ts">
import type { ImportFileError } from '@/domains/trip-data/types/import-types'

withDefaults(
  defineProps<{
    errors: readonly ImportFileError[]
    title?: string
    advice?: string
  }>(),
  {
    title: 'Tabiki cannot read your trip.',
    advice:
      'Correct that line in a text editor. Then add your trip again. If the line holds a name with symbols, put quotes around the name.',
  },
)

const PLAIN_NAMES: Record<string, string> = {
  'input.trkip': 'Pasted text',
  folder: 'Your files',
}

function place({ file, line }: ImportFileError): string | undefined {
  if (file === undefined) return undefined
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
      {{ title }}
    </p>
    <ul class="mt-2 flex flex-col gap-2">
      <li v-for="(item, index) in errors" :key="index">
        <span v-if="place(item)" style="font-family: var(--font-mono)">
          {{ place(item) }}
        </span>
        <span class="block" style="color: var(--color-ink-dim)">
          {{ item.error }}
        </span>
      </li>
    </ul>
    <p class="mt-2">{{ advice }}</p>
  </div>
</template>
