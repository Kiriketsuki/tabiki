<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/vue'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import { useFocusReturn } from '@/shared/ui/use-focus-return'

defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()
useFocusReturn()

/** The keyboard of a phone covers the page, so the window follows the free part. */
const free = ref<{ top: string; height: string }>()
function fit(): void {
  const view = window.visualViewport
  if (view)
    free.value = { top: `${view.offsetTop}px`, height: `${view.height}px` }
}
onMounted(() => {
  fit()
  window.visualViewport?.addEventListener('resize', fit)
  window.visualViewport?.addEventListener('scroll', fit)
})
onUnmounted(() => {
  window.visualViewport?.removeEventListener('resize', fit)
  window.visualViewport?.removeEventListener('scroll', fit)
})
</script>

<template>
  <Dialog :open="true" class="today-sheet" @close="emit('close')">
    <div class="today-sheet__scrim" aria-hidden="true" />
    <div class="today-sheet__free" :style="free">
      <DialogPanel class="today-sheet__panel">
        <header class="today-sheet__header">
          <DialogTitle class="today-sheet__title">
            <bdi>{{ title }}</bdi>
          </DialogTitle>
          <PaperButton
            kind="quiet"
            class="today-sheet__close paper-edge"
            aria-label="Close"
            @click="emit('close')"
          >
            <FieldIcon name="close" />
          </PaperButton>
        </header>
        <div class="today-sheet__body"><slot /></div>
      </DialogPanel>
    </div>
  </Dialog>
</template>
