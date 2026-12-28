<script setup lang="ts">
import { PaperButton } from '@/shared/ui/paper'

const emit = defineEmits<{
  keepYours: []
  takeIncoming: []
  keepBoth: []
  reset: []
}>()
</script>

<template>
  <div class="quick-actions">
    <PaperButton @click="emit('keepYours')">Keep yours</PaperButton>
    <PaperButton @click="emit('takeIncoming')">Take from the file</PaperButton>
    <PaperButton @click="emit('keepBoth')">Keep both</PaperButton>
    <PaperButton @click="emit('reset')">Start again</PaperButton>
    <small>
      These buttons set one day at a time. "Keep yours" leaves your day as it
      is. "Take from the file" replaces it with the day from the file. "Keep
      both" adds the different stops from the file to yours. "Start again" goes
      back to your day.
    </small>
  </div>
</template>

<style scoped>
.quick-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--paper-gap);
}

.quick-actions small {
  grid-column: 1 / -1;
}
</style>
