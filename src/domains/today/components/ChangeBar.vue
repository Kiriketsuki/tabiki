<script setup lang="ts">
import type { ChangeBar } from '../composables/use-quick-changes'

defineProps<{ bar: ChangeBar; busy: boolean }>()
const emit = defineEmits<{ undo: [] }>()
</script>

<template>
  <div class="today-bar">
    <p role="status">{{ bar.text }}</p>
    <button
      v-if="bar.canUndo"
      type="button"
      class="today-button"
      :disabled="busy"
      @click="emit('undo')"
    >
      Undo
    </button>
  </div>
</template>
