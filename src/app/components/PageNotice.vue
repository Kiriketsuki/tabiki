<script setup lang="ts">
import { computed } from 'vue'
import { appCopyIsNew } from '@/app/app-copy'
import { updateApp, updateReady, updating } from '@/app/app-update'
import { loadWantedPage, pageState } from '@/app/page-files'

const showUpdate = computed(() => pageState.value === 'ready' && updateReady.value)
const message = computed(() => {
  if (pageState.value === 'slow') return 'Loading…'
  if (pageState.value === 'missing') return ''
  if (showUpdate.value) return 'A new version of Tabiki is ready.'
  return appCopyIsNew.value ? 'Tabiki now works without a signal.' : ''
})
</script>

<template>
  <div class="page-notice">
    <div
      :class="{
        'page-notice__bar': message,
        'page-notice__bar--quiet': pageState === 'ready' && !showUpdate && appCopyIsNew,
      }"
    >
      <span aria-live="polite" aria-atomic="true">{{ message }}</span>
      <button
        v-if="showUpdate"
        type="button"
        class="paper-button"
        data-kind="primary"
        :disabled="updating"
        @click="updateApp"
      >
        Update
      </button>
    </div>
    <div
      v-if="pageState === 'missing'"
      class="page-notice__bar"
      role="alert"
    >
      <h1>This page did not open. Check your signal, then try again.</h1>
      <button
        type="button"
        class="paper-button"
        data-kind="primary"
        @click="loadWantedPage"
      >
        Try again
      </button>
    </div>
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
  gap: var(--paper-margin);
  padding: var(--paper-gap) var(--paper-margin);
  border-block-start: var(--paper-line);
  background: var(--paper-panel);
}

/* This line asks for nothing, so a tap goes to the page below it. */
.page-notice__bar--quiet {
  pointer-events: none;
}

.page-notice__bar button {
  flex: none;
}

.page-notice__bar h1 {
  font: inherit;
}
</style>
