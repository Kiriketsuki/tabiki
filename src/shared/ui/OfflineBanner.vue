<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref, onMounted, onUnmounted } from 'vue'

const isOffline = ref(!navigator.onLine)
const showBackOnline = ref(false)
let backOnlineTimer: ReturnType<typeof setTimeout> | null = null

function onOnline() {
  isOffline.value = false
  showBackOnline.value = true
  backOnlineTimer = setTimeout(() => {
    showBackOnline.value = false
  }, 2500)
}

function onOffline() {
  isOffline.value = true
  showBackOnline.value = false
  if (backOnlineTimer) {
    clearTimeout(backOnlineTimer)
    backOnlineTimer = null
  }
}

onMounted(() => {
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
})

onUnmounted(() => {
  window.removeEventListener('online', onOnline)
  window.removeEventListener('offline', onOffline)
  if (backOnlineTimer) clearTimeout(backOnlineTimer)
})
</script>

<template>
  <div
    v-if="isOffline || showBackOnline"
    role="status"
    aria-live="polite"
    style="
      flex: none;
      position: relative;
      z-index: 10;
      padding: var(--space-2) var(--space-6);
      background: var(--color-surface);
      border-bottom: 1px solid var(--color-border);
      box-shadow: var(--shadow-md);
      font-family: var(--font-body);
      font-size: var(--text-sm);
      color: var(--color-ink);
      text-align: center;
    "
  >
    <span v-if="isOffline"
      ><FieldIcon name="offline" /> No signal. Tabiki saves everything on this
      device.</span
    >
    <span v-else-if="showBackOnline"
      ><FieldIcon name="check" /> The signal is back.</span
    >
  </div>
</template>
