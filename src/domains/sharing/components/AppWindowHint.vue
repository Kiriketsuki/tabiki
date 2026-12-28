<script setup lang="ts">
import { computed, ref } from 'vue'
import { browserAddress, phoneOfAppWindow } from '@/app/app-window'

const props = defineProps<{ tripId: string; link: string }>()

const HIDDEN_KEY = `tabiki:app-window-hint-hidden:${props.tripId}`

const phone = phoneOfAppWindow(navigator)
const browser = phone === 'iphone' ? 'Safari' : 'your browser'
const address = computed(() => phone && browserAddress(props.link, phone))
// The days of the trip stay on the first screen until the friend needs the steps.
const hasTried = ref(false)
const isShown = ref(phone !== null && !isHidden())

function isHidden(): boolean {
  try {
    return localStorage.getItem(HIDDEN_KEY) !== null
  } catch {
    return false
  }
}

function hide(): void {
  isShown.value = false
  try {
    localStorage.setItem(HIDDEN_KEY, '1')
  } catch {
    // Without storage, the line comes back at the next visit.
  }
}
</script>

<template>
  <div v-if="isShown" class="app-window-hint">
    <p>To keep this trip for flight mode, open it in {{ browser }} first.</p>
    <div class="app-window-hint__actions">
      <a
        v-if="address"
        :href="address"
        class="app-window-hint__open"
        @click="hasTried = true"
      >
        Open in {{ phone === 'iphone' ? 'Safari' : 'browser' }}
      </a>
      <button type="button" @click="hide">Hide this</button>
    </div>
    <p role="status" class="app-window-hint__steps">
      <template v-if="!address || hasTried">
        {{ address ? 'Nothing opens? ' : '' }}Tap
        <strong>Copy link</strong> above. Then open {{ browser }} and paste the
        link.
      </template>
    </p>
  </div>
</template>

<style scoped>
.app-window-hint {
  padding-block-start: var(--paper-gap);
  border-block-start: var(--paper-fold);
}

.app-window-hint__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--paper-margin);
}

.app-window-hint :is(a, button) {
  align-content: center;
  min-block-size: var(--paper-hit);
  text-decoration: underline;
  cursor: pointer;
}

.app-window-hint__open {
  font-weight: bold;
}

.app-window-hint__steps:not(:empty) {
  padding-block-end: var(--paper-gap);
  font: var(--paper-small);
  color: var(--paper-quiet);
}
</style>
