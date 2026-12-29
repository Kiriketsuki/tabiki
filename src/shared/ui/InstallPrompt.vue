<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import { computed, ref } from 'vue'
import { installEvent } from '@/shared/install-prompt'

const DISMISSED_KEY = 'trkip:install-prompt-dismissed'

function wasDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) !== null
  } catch {
    // localStorage may be unavailable, so show the prompt.
    return false
  }
}

const dismissed = ref(wasDismissed())
const visible = computed(() => installEvent.value !== null && !dismissed.value)

async function install() {
  const event = installEvent.value
  if (!event) return
  await event.prompt()
  await event.userChoice
  installEvent.value = null
}

function dismiss() {
  try {
    localStorage.setItem(DISMISSED_KEY, 'true')
  } catch {
    // localStorage may be unavailable in some browsing contexts
  }
  dismissed.value = true
}
</script>

<template>
  <div
    v-if="visible"
    class="install-prompt"
    role="banner"
    aria-label="Put Tabiki on the home screen"
  >
    <span>
      Put Tabiki on your home screen. Then it also opens without a signal.
    </span>
    <div class="paper-notice-actions">
      <PaperButton @click="install">Install</PaperButton>
      <PaperButton kind="quiet" aria-label="Not now" @click="dismiss">
        <FieldIcon name="close" />
      </PaperButton>
    </div>
  </div>
</template>

<style scoped>
.install-prompt {
  display: flex;
  flex-wrap: wrap;
  gap: var(--paper-gap);
  align-items: center;
  padding: var(--paper-gap) var(--paper-margin);
  border-block-start: var(--paper-line);
}

.install-prompt > span {
  flex: 1 1 var(--paper-words);
  min-inline-size: 0;
}

.install-prompt .paper-notice-actions {
  justify-content: end;
}
</style>
