<script setup lang="ts">
import { useTestDayStore } from '../stores/test-day-store'

const store = useTestDayStore()
</script>

<template>
  <button
    type="button"
    class="test-setting"
    aria-haspopup="dialog"
    @click="store.isSheetOpen = true"
  >
    {{ store.test ? 'Change the test' : 'Choose a day' }}
  </button>
</template>

<style scoped>
.test-setting {
  min-height: var(--tap-target);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-edge);
  border-radius: var(--radius-stamp);
  background: var(--color-surface);
  color: var(--color-ink);
  font: inherit;
  font-weight: 600;
}
</style>
