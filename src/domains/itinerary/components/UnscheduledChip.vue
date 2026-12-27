<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  count: number
}>()

const emit = defineEmits<{
  (e: 'click'): void
}>()

const label = computed(() => `${props.count} without a day`)
</script>

<template>
  <button
    v-if="count > 0"
    type="button"
    class="unscheduled-chip"
    :aria-label="`Show ${count} ${count === 1 ? 'place' : 'places'} without a day`"
    @click="emit('click')"
  >
    <span class="unscheduled-chip__dot" aria-hidden="true" />
    <span class="unscheduled-chip__label">{{ label }}</span>
  </button>
</template>

<style scoped>
.unscheduled-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--paper-gap);
  min-height: var(--paper-hit);
  padding-inline: var(--paper-margin);
  border: var(--paper-line);
  border-color: var(--paper-quiet);
  background: var(--paper-bg);
  color: var(--paper-ink);
  font: var(--paper-small);
  font-weight: 700;
  cursor: pointer;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}

.unscheduled-chip__dot {
  flex: none;
  width: var(--paper-gap);
  height: var(--paper-gap);
  border-radius: var(--radius-pill);
  background: var(--paper-pen);
}
</style>
