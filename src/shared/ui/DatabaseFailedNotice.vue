<script setup lang="ts">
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
    <p class="database-failed__text">
      Tabiki cannot open the trip database on this device. Close other Tabiki
      tabs, then reload. New changes are not saved while you see this message.
    </p>
    <button type="button" class="database-failed__button" @click="reload">
      Reload
    </button>
  </div>
</template>

<style scoped>
.database-failed {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 9999;
  padding: calc(var(--space-4) + env(safe-area-inset-top)) var(--space-6)
    var(--space-4);
  background: var(--color-surface);
  border-bottom: 2px solid var(--color-accent-danger);
  box-shadow: var(--shadow-md);
  font-family: var(--font-body);
  color: var(--color-ink);
  text-align: center;
}

.database-failed__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--text-xl);
  font-weight: 600;
}

.database-failed__text {
  max-width: 32rem;
  margin: var(--space-2) auto var(--space-3);
  font-size: var(--text-sm);
}

.database-failed__button {
  min-height: 44px;
  padding: var(--space-2) var(--space-6);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-stamp);
  font: inherit;
  font-weight: 600;
  color: var(--color-ink);
  cursor: pointer;
}
</style>
