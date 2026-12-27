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
        <span>{{ line.place }}</span>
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
  padding: var(--space-4);
  border: 1px solid var(--color-accent-danger);
  border-radius: var(--radius-card);
  background: var(--color-card);
}

.code-check ul {
  list-style: none;
  margin: var(--space-3) 0;
  padding: 0;
  max-height: 16rem;
  overflow-y: auto;
}

.code-check li {
  padding: var(--space-2) 0;
  border-top: 1px dashed var(--color-rule);
  overflow-wrap: anywhere;
}

.code-check li span {
  display: block;
  font-size: var(--text-sm);
}

.code-check li bdi {
  font-weight: 600;
}

.code-check label {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--tap-target);
  font-weight: 600;
  cursor: pointer;
}

.code-check input {
  flex: none;
  width: 1.25rem;
  height: 1.25rem;
  accent-color: var(--color-accent-primary);
}
</style>
