<script setup lang="ts">
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/vue'
import FieldIcon from '@/shared/ui/FieldIcon.vue'

defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <Dialog :open="true" class="today-sheet" @close="emit('close')">
    <div class="today-sheet__scrim" aria-hidden="true" />
    <DialogPanel class="today-sheet__panel">
      <header class="today-sheet__header">
        <DialogTitle class="today-sheet__title">
          <bdi>{{ title }}</bdi>
        </DialogTitle>
        <button
          type="button"
          class="today-sheet__close"
          aria-label="Close"
          @click="emit('close')"
        >
          <FieldIcon name="close" />
        </button>
      </header>
      <slot />
    </DialogPanel>
  </Dialog>
</template>
