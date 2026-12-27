<script setup lang="ts">
import { computed } from 'vue'
import { PaperButton } from '@/shared/ui/paper'

const props = defineProps<{ names: readonly string[] }>()
const emit = defineEmits<{ close: [] }>()

const title = computed(() =>
  props.names.length === 1
    ? '1 file is not on this device.'
    : `${props.names.length} files are not on this device.`,
)
</script>

<template>
  <div role="alert" class="missing-files">
    <p class="missing-files__title">Your trip is here. {{ title }}</p>
    <ul>
      <li v-for="(name, index) in names" :key="index">{{ name }}</li>
    </ul>
    <p>
      A trip file holds only the names of tickets and photos. Keep the original
      files, or restore a backup from the other device.
    </p>
    <PaperButton kind="primary" @click="emit('close')">
      Open the trip
    </PaperButton>
  </div>
</template>

<style scoped>
.missing-files {
  display: grid;
  gap: var(--paper-margin);
  overflow-wrap: anywhere;
}

.missing-files__title {
  font-weight: 700;
}

.missing-files li {
  padding-block: var(--paper-gap);
  border-block-end: var(--paper-line);
}
</style>
