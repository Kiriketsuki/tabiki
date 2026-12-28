<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'

withDefaults(defineProps<{ text?: string }>(), {
  text: 'Save the map for use without a signal',
})
</script>

<template>
  <button type="button" class="reminder" aria-haspopup="dialog">
    <FieldIcon name="download" />
    <span>{{ text }}</span>
  </button>
</template>

<style scoped>
.reminder {
  display: flex;
  flex: 0 0 100%;
  align-items: center;
  gap: var(--paper-gap);
  min-block-size: var(--paper-hit);
  color: var(--paper-ink);
  font: var(--paper-small);
  text-align: start;
  cursor: pointer;
}

.reminder > svg {
  flex: none;
  inline-size: var(--paper-margin);
  block-size: var(--paper-margin);
}
</style>
