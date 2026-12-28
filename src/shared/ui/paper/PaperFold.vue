<script setup lang="ts">
import FieldIcon from '../FieldIcon.vue'

/** Words that open more at the same place. The arrow turns up while it is open. */
defineProps<{ label: string }>()
const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <details
    class="paper-fold"
    :open="open"
    @toggle="open = ($event.target as HTMLDetailsElement).open"
  >
    <summary>
      <span>{{ label }}</span>
      <FieldIcon :name="open ? 'up' : 'down'" />
    </summary>
    <slot />
  </details>
</template>

<style scoped>
.paper-fold {
  inline-size: 100%;
}

summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--paper-gap);
  min-block-size: var(--paper-hit);
  border-block-end: var(--paper-line);
  color: var(--paper-ink);
  font: var(--paper-text);
  list-style: none;
  cursor: pointer;
}

/* WebKit draws the triangle of the browser with its own part. */
summary::-webkit-details-marker {
  display: none;
}

summary > span {
  min-inline-size: 0;
}

svg {
  inline-size: var(--paper-section);
  block-size: var(--paper-section);
}
</style>
