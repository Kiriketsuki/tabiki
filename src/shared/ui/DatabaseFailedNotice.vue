<script setup lang="ts">
import { PaperButton } from './paper'
import { inject } from 'vue'
import { DATABASE_FAILED_KEY } from '@/shared/db/database-status'

const failed = inject(DATABASE_FAILED_KEY, false)

function reload(): void {
  window.location.reload()
}
</script>

<template>
  <div v-if="failed" class="database-failed" role="alert">
    <h2 class="database-failed__title">Your trips did not open</h2>
    <p>
      Tabiki cannot open the trip database on this device. Close other Tabiki
      tabs, then reload. New changes are not saved while you see this message.
    </p>
    <div class="paper-notice-actions">
      <PaperButton kind="primary" @click="reload">Reload</PaperButton>
    </div>
  </div>
</template>

<style scoped>
.database-failed {
  display: flex;
  flex-direction: column;
  flex: none;
  gap: var(--paper-gap);
  padding: var(--paper-gap) var(--paper-margin) var(--paper-margin);
  border-block-end: var(--paper-line);
}

.database-failed__title {
  color: var(--paper-pen);
  font-weight: 700;
}
</style>
