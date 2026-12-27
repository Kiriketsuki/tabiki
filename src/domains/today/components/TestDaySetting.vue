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
  min-height: var(--paper-hit);
  padding: var(--paper-unit) var(--paper-margin);
  border: var(--paper-line);
  border-color: var(--paper-quiet);
  color: var(--paper-ink);
  font: var(--paper-text);
}
</style>
