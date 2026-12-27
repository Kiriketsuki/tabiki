<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  count: number
}>()

const emit = defineEmits<{
  (e: 'click'): void
}>()

const label = computed(() => `${props.count} unscheduled`)
</script>

<template>
  <button
    v-if="count > 0"
    type="button"
    class="unscheduled-chip"
    :aria-label="`${count} unscheduled ${count === 1 ? 'place' : 'places'} — tap to view`"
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
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-accent-info);
  border-radius: var(--radius-pill);
  background: color-mix(
    in oklab,
    var(--color-accent-info) 10%,
    var(--color-surface)
  );
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-accent-info);
  cursor: pointer;
  box-shadow: var(--shadow-sm);
  transition:
    transform var(--motion-feedback) var(--ease-standard),
    background-color var(--motion-feedback) var(--ease-standard);
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}

.unscheduled-chip:hover {
  background: color-mix(
    in oklab,
    var(--color-accent-info) 18%,
    var(--color-surface)
  );
}

.unscheduled-chip:active {
  transform: translateY(1px);
}

.unscheduled-chip:focus-visible {
  outline: 2px solid var(--color-accent-info);
  outline-offset: 2px;
}

.unscheduled-chip__dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--color-accent-info);
}

.unscheduled-chip__label {
  line-height: 1;
}

@media (prefers-reduced-motion: reduce) {
  .unscheduled-chip {
    transition: none;
  }
}
</style>
