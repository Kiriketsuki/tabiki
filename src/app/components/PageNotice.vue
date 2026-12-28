<script setup lang="ts">
import { computed } from 'vue'
import { appCopyIsNew } from '@/app/app-copy'
import { updateApp, updateReady, updating } from '@/app/app-update'
import { loadWantedPage, pageState } from '@/app/page-files'

const showUpdate = computed(
  () => pageState.value === 'ready' && updateReady.value,
)
const message = computed(() => {
  if (pageState.value === 'slow') return 'Loading…'
  if (pageState.value === 'missing') return ''
  if (showUpdate.value) return 'A new version of Tabiki is ready.'
  return appCopyIsNew.value ? 'Tabiki now works without a signal.' : ''
})
</script>

<template>
  <div class="page-notice">
    <div :class="{ 'page-notice__bar': message }">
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
    <div v-if="pageState === 'missing'" class="page-notice__bar" role="alert">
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
/* Leave room above the tabs so that the notice cannot cover the focus. */
.page-notice__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--paper-margin);
  padding: var(--paper-gap) var(--paper-margin);
  border-block-start: var(--paper-line);
  background: var(--paper-panel);
}

.page-notice__bar:has(button) > :first-child {
  flex: 1 1 var(--paper-words);
}

.page-notice__bar button {
  flex: none;
}

.page-notice__bar h1 {
  font: inherit;
}
</style>
