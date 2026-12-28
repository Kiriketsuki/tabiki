<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperMessage } from '@/shared/ui/paper'
import { ref, onMounted, onUnmounted } from 'vue'

const isOffline = ref(!navigator.onLine)
const showBackOnline = ref(false)
let backOnlineTimer: ReturnType<typeof setTimeout> | null = null

function onOnline() {
  if (!isOffline.value) return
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
  <div aria-live="polite" aria-atomic="true">
    <PaperMessage
      v-if="isOffline || showBackOnline"
      class="offline-banner"
      kind="empty"
    >
      <template v-if="isOffline">
        <FieldIcon name="offline" /> No signal. Tabiki saves everything on this
        device.
      </template>
      <template v-else>
        <FieldIcon name="check" /> The signal is back.
      </template>
    </PaperMessage>
  </div>
</template>

<style scoped>
.offline-banner {
  flex: none;
  padding: var(--paper-gap) var(--paper-margin);
  border-block-end: var(--paper-line);
}
</style>
