<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref, onMounted, onUnmounted } from 'vue'

const DISMISSED_KEY = 'trkip:install-prompt-dismissed'

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed'
    platform: string
  }>
}

const visible = ref(false)
let deferredPrompt: BeforeInstallPromptEvent | null = null

function onBeforeInstallPrompt(e: Event) {
  e.preventDefault()
  deferredPrompt = e as BeforeInstallPromptEvent
  try {
    if (!localStorage.getItem(DISMISSED_KEY)) {
      visible.value = true
    }
  } catch {
    // localStorage may be unavailable — show prompt anyway
    visible.value = true
  }
}

async function install() {
  if (!deferredPrompt) return
  await deferredPrompt.prompt()
  await deferredPrompt.userChoice
  deferredPrompt = null
  visible.value = false
}

function dismiss() {
  try {
    localStorage.setItem(DISMISSED_KEY, 'true')
  } catch {
    // localStorage may be unavailable in some browsing contexts
  }
  visible.value = false
}

onMounted(() => {
  window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
})

onUnmounted(() => {
  window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
})
</script>

<template>
  <div
    v-if="visible"
    class="install-prompt"
    role="banner"
    aria-label="Install app prompt"
  >
    <span class="install-prompt__text">
      Add Tabiki to your home screen for the best experience
    </span>
    <button class="install-prompt__install-btn" @click="install">
      Install
    </button>
    <button
      class="install-prompt__dismiss-btn"
      aria-label="Dismiss install prompt"
      @click="dismiss"
    >
      <FieldIcon name="close" />
    </button>
  </div>
</template>

<style scoped>
.install-prompt {
  position: fixed;
  bottom: 1rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 9999;
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-4) var(--space-6);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-paper);
  box-shadow: var(--shadow-md);
  font-family: var(--font-body);
  color: var(--color-ink);
  max-width: 90vw;
  white-space: nowrap;
}

.install-prompt__text {
  font-size: var(--text-sm);
}

.install-prompt__install-btn {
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
  padding: var(--space-1);
  background: transparent;
  border: none;
  color: var(--color-ink-dim);
  font-size: var(--text-lg);
  cursor: pointer;
  line-height: 1;
  flex-shrink: 0;
}
</style>
