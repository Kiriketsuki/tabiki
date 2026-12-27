<script setup lang="ts">
import { appCopyIsNew } from '@/app/app-copy'
import { updateApp, updateReady, updating } from '@/app/app-update'
import { loadWantedPage, pageState } from '@/app/page-files'
</script>

<template>
  <div class="page-notice">
    <p v-if="pageState === 'slow'" class="page-notice__bar" role="status">
      Loading…
    </p>
    <div
      v-else-if="pageState === 'missing'"
      class="page-notice__bar"
      role="alert"
    >
      <span>This page did not open. Check your signal, then try again.</span>
      <button type="button" class="page-notice__button" @click="loadWantedPage">
        Try again
      </button>
    </div>
    <div v-else-if="updateReady" class="page-notice__bar" role="status">
      <span>A new version of Tabiki is ready.</span>
      <button
        type="button"
        class="page-notice__button"
        :disabled="updating"
        @click="updateApp"
      >
        Update
      </button>
    </div>
    <p
      v-else-if="appCopyIsNew"
      class="page-notice__bar page-notice__bar--quiet"
      aria-live="polite"
    >
      Tabiki now works without a signal.
    </p>
  </div>
</template>

<style scoped>
/* The bar lies on the page above the tabs, so that the page does not jump. The
   plus menu comes later in the page and lies on the bar. */
.page-notice {
  flex: none;
  position: relative;
  z-index: 10;
  height: 0;
}

.page-notice__bar {
  position: absolute;
  inset: auto 0 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  margin: 0;
  padding: var(--space-2) var(--space-4);
  background: var(--color-surface);
  border-top: 1px solid var(--color-border);
  box-shadow: var(--shadow-md);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink);
}

/* This line asks for nothing, so a tap goes to the page below it. */
.page-notice__bar--quiet {
  pointer-events: none;
}

.page-notice__button {
  flex-shrink: 0;
  min-height: var(--tap-target);
  padding: var(--space-2) var(--space-4);
  background: var(--color-accent-primary);
  color: var(--color-on-accent);
  border: none;
  border-radius: var(--radius-stamp);
  font: inherit;
  cursor: pointer;
}
</style>
