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
  <p
    v-if="errors.length === 1 && errors[0].limit"
    role="alert"
    class="import-errors"
  >
    {{ errors[0].error }}
  </p>
  <div v-else role="alert" class="import-errors">
    <p class="import-errors__title">{{ title }}</p>
    <ul>
      <li v-for="(item, index) in errors" :key="index">
        <strong v-if="place(item)">{{ place(item) }}</strong>
        {{ item.error }}
      </li>
    </ul>
    <p>{{ advice }}</p>
  </div>
</template>

<style scoped>
.import-errors {
  display: grid;
  gap: var(--paper-gap);
  padding-block-start: var(--paper-gap);
  border-block-start: var(--paper-fold);
  overflow-wrap: anywhere;
}

.import-errors__title {
  color: var(--paper-pen);
  font-weight: 700;
}

.import-errors ul {
  display: grid;
  gap: var(--paper-gap);
}

.import-errors strong {
  display: block;
}
</style>
