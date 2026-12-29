<script setup lang="ts">
import { computed, ref, watch } from 'vue'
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

// Loading can hide the same update on every slow page. Say each notice
// once, but leave its words beside the button when the notice returns.
const announced = new Set<string>()
const reminder = ref(false)
watch(
  message,
  (words) => {
    reminder.value = announced.has(words)
    if (words && pageState.value === 'ready') announced.add(words)
  },
  { immediate: true },
)
</script>

<template>
  <div class="page-notice">
    <div :class="{ 'page-notice__bar': message }">
      <span>
        <span aria-live="polite" aria-atomic="true">{{
          reminder ? '' : message
        }}</span>
        <template v-if="reminder">{{ message }}</template>
      </span>
      <div v-if="showUpdate" class="paper-notice-actions">
        <button
          type="button"
          class="paper-button"
          data-kind="primary"
          :disabled="updating"
          @click="updateApp"
        >
          Update
        </button>
      </div>
    </div>
    <div v-if="pageState === 'missing'" class="page-notice__bar" role="alert">
      <h1>This page did not open. Check your signal, then try again.</h1>
      <div class="paper-notice-actions">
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

/* A line without an action does not take taps. The notice box can still scroll. */
.page-notice__bar:not(:has(button)) {
  pointer-events: none;
}

.page-notice__bar:has(button) > :first-child {
  flex: 1 1 var(--paper-words);
  /* Keep short words and their action together in the middle of the bar. */
  max-inline-size: max-content;
}

.page-notice__bar .paper-notice-actions {
  background: var(--paper-panel);
  justify-content: center;
}

.page-notice__bar h1 {
  font: inherit;
}
</style>
