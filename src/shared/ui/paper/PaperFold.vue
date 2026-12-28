<script setup lang="ts">
import FieldIcon from '../FieldIcon.vue'

/** Words that open more at the same place. The arrow turns up while it is open. */
defineProps<{ label: string; detail?: string }>()
const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <details
    class="paper-more"
    :open="open"
    @toggle="open = ($event.target as HTMLDetailsElement).open"
  >
    <summary>
      <span v-if="detail">
        {{ label }}
        <small>{{ detail }}</small>
      </span>
      <template v-else>{{ label }}</template>
      <FieldIcon :name="open ? 'up' : 'down'" />
    </summary>
    <slot :open="open" />
  </details>
</template>

<style scoped>
.paper-more {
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

summary span {
  padding-block: var(--paper-gap);
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

summary small {
  display: block;
}

svg {
  flex: none;
  inline-size: var(--paper-section);
  block-size: var(--paper-section);
}
</style>
