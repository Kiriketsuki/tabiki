<script setup lang="ts">
import { computed, ref } from 'vue'
import { browserAddress, phoneOfAppWindow } from '@/app/app-window'

const props = defineProps<{ tripId: string; link: string }>()

const HIDDEN_KEY = `tabiki:app-window-hint-hidden:${props.tripId}`

const phone = phoneOfAppWindow(navigator)
const browser = phone === 'iphone' ? 'Safari' : 'your browser'
const address = computed(() => phone && browserAddress(props.link, phone))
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
    <a v-if="address" :href="address" class="app-window-hint__open">
      Open in {{ phone === 'iphone' ? 'Safari' : 'browser' }}
    </a>
    <p class="app-window-hint__steps">
      {{ address ? 'Nothing opens? ' : '' }}Tap
      <strong>Copy link</strong> above. Then open {{ browser }} and paste the
      link.
    </p>
    <button type="button" @click="hide">Hide this</button>
  </div>
</template>

<style scoped>
.app-window-hint {
  display: grid;
  justify-items: start;
  padding-block-start: var(--paper-gap);
  border-block-start: var(--paper-fold);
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

.app-window-hint__steps {
  font: var(--paper-small);
  color: var(--paper-quiet);
}
</style>
