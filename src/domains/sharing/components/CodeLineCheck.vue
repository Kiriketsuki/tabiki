<script setup lang="ts">
import type { CodeLine } from '@/domains/sharing/services/code-check'

defineProps<{ lines: readonly CodeLine[] }>()
const accepted = defineModel<boolean>({ required: true })
</script>

<template>
  <div class="code-check">
    <p>
      These lines look like a code or a number that only you need. The group
      would see them. Change them in the trip, or share them as they are.
    </p>
    <ul>
      <li v-for="(line, index) in lines" :key="index">
        <small>{{ line.place }}</small>
        <bdi>{{ line.text }}</bdi>
      </li>
    </ul>
    <label>
      <input v-model="accepted" type="checkbox" />
      Share these lines with the group
    </label>
  </div>
</template>

<style scoped>
.code-check {
  display: grid;
  gap: var(--paper-gap);
}

.code-check ul {
  max-block-size: calc(5 * var(--paper-hit));
  overflow-y: auto;
  border-block-end: var(--paper-line);
}

.code-check li {
  padding-block: var(--paper-gap);
  border-block-start: var(--paper-line);
}

.code-check li small {
  display: block;
}

.code-check label {
  display: flex;
  align-items: center;
  gap: var(--paper-gap);
  min-block-size: var(--paper-hit);
  font-weight: 700;
  cursor: pointer;
}

.code-check input {
  flex: none;
  inline-size: var(--paper-section);
  block-size: var(--paper-section);
  accent-color: var(--paper-ink);
}
</style>
