<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import PaperButton from './PaperButton.vue'
import FieldIcon from '../FieldIcon.vue'

const props = defineProps<{ open: boolean; title: string }>()
const emit = defineEmits<{ close: [] }>()
const leaf = ref<HTMLDialogElement>()
const head = ref<HTMLElement>()
const body = ref<HTMLElement>()
const heading = useId()
let opener: HTMLElement | null = null
let resize: ResizeObserver | undefined

function revealField() {
  const active = document.activeElement
  if (active && body.value?.contains(active))
    active.scrollIntoView({ block: 'nearest', behavior: 'instant' })
}

function fit() {
  const view = window.visualViewport
  const dialog = leaf.value
  if (!view || !dialog?.open) return
  dialog.style.setProperty('--leaf-height', view.height + 'px')
  dialog.style.setProperty('--leaf-top', view.offsetTop + 'px')
}

function close() {
  resize?.disconnect()
  resize = undefined
  window.visualViewport?.removeEventListener('resize', fit)
  window.visualViewport?.removeEventListener('scroll', fit)
  if (leaf.value?.open) leaf.value.close()
  opener?.focus({ preventScroll: true })
  opener = null
}

watch(
  [leaf, () => props.open],
  ([dialog, open]) => {
    if (!dialog) return
    if (!open) return close()
    if (dialog.open) return
    if (document.querySelector('dialog[open]')) return emit('close')
    opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    dialog.showModal()
    // A keyboard can shrink the form after the viewport event fires.
    if (body.value && typeof ResizeObserver !== 'undefined') {
      resize = new ResizeObserver(revealField)
      resize.observe(body.value)
      // A longer title can move the field without changing the size of the form.
      if (head.value) resize.observe(head.value)
    }
    window.visualViewport?.addEventListener('resize', fit)
    window.visualViewport?.addEventListener('scroll', fit)
    fit()
  },
  { flush: 'post' },
)
onBeforeUnmount(close)

/**
 * Chrome lets a page refuse to close only once. The next Escape, or the next back button
 * of Android, closes the window by force. The words of a form must stay in sight then, so
 * a window that the page still wants open opens again.
 */
async function closedByForce(): Promise<void> {
  if (!props.open) return
  emit('close')
  await nextTick()
  if (props.open && leaf.value && !leaf.value.open) leaf.value.showModal()
}
</script>

<template>
  <dialog
    ref="leaf"
    class="paper-window"
    :aria-labelledby="heading"
    @cancel.prevent="emit('close')"
    @close="closedByForce"
  >
    <header ref="head">
      <h2 :id="heading">{{ title }}</h2>
      <PaperButton
        kind="quiet"
        class="paper-edge"
        aria-label="Close"
        @click="emit('close')"
      >
        <FieldIcon name="close" />
      </PaperButton>
    </header>
    <div ref="body" class="paper-body"><slot /></div>
    <footer v-if="$slots.actions"><slot name="actions" /></footer>
  </dialog>
</template>
