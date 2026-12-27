<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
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
    <span class="install-prompt__text">
      Put Tabiki on your home screen. Then it also opens without a signal.
    </span>
    <button class="install-prompt__install-btn" @click="install">
      Install
    </button>
    <button
      class="install-prompt__dismiss-btn"
      aria-label="Not now"
      @click="dismiss"
    >
      <FieldIcon name="close" />
    </button>
  </div>
</template>

<style scoped>
.install-prompt {
  flex: none;
  position: relative;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-4);
  background: var(--color-surface);
  border-top: 1px solid var(--color-border);
  font-family: var(--font-body);
  color: var(--color-ink);
}

.install-prompt__text {
  font-size: var(--text-sm);
}

.install-prompt__install-btn {
  min-height: var(--tap-target);
  padding: var(--space-2) var(--space-4);
  background: var(--color-accent-primary);
  color: var(--color-surface);
  border: none;
  border-radius: var(--radius-stamp);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  cursor: pointer;
  flex-shrink: 0;
}

.install-prompt__dismiss-btn {
  min-width: var(--tap-target);
  min-height: var(--tap-target);
  background: transparent;
  border: none;
  color: var(--color-ink-dim);
  font-size: var(--text-lg);
  cursor: pointer;
  line-height: 1;
  flex-shrink: 0;
}
</style>
