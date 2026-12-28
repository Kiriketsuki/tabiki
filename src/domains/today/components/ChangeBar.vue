<script setup lang="ts">
import { GROUP_SEES_OLD } from '@/domains/sharing/group-words'
import type { ChangeBar } from '../composables/use-quick-changes'

defineProps<{
  bar: ChangeBar
  busy: boolean
  /** The group sees an older plan, and one tap sends this one. */
  canSend: boolean
}>()
const emit = defineEmits<{ undo: []; send: [] }>()
</script>

<template>
  <div class="today-bar">
    <p role="status">
      {{ canSend ? `${bar.text} ${GROUP_SEES_OLD}` : bar.text }}
    </p>
    <div v-if="bar.canUndo || canSend" class="today-bar__buttons">
      <button
        v-if="bar.canUndo"
        type="button"
        class="today-button"
        :disabled="busy"
        @click="emit('undo')"
      >
        Undo
      </button>
      <button
        v-if="canSend"
        type="button"
        class="today-button"
        :disabled="busy"
        @click="emit('send')"
      >
        Send
      </button>
    </div>
  </div>
</template>
