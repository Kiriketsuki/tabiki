<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'

defineProps<{ mainClass?: string }>()

/** A browser can stop with half a button under a row or below a window. */
function showFocus(event: FocusEvent): void {
  const field = event.target
  if (!(field instanceof HTMLElement) || !field.matches(':focus-visible'))
    return
  // The window itself can take focus first. Keep its chosen position.
  if (
    !field.parentElement?.closest(
      'form, [role="tabpanel"], dialog[open], [role="dialog"]',
    )
  )
    return
  requestAnimationFrame(() => {
    if (document.activeElement !== field) return
    // Tab can land in the middle of a long report. Read it from the start.
    if (field.hasAttribute('data-focus-start')) {
      field.scrollIntoView({ block: 'start', behavior: 'instant' })
      return
    }
    const box = field.getBoundingClientRect()
    // Put the first line below the fixed heading. A stop can be taller than the list.
    const inset =
      field.closest<HTMLElement>('[data-focus-inset]')?.dataset.focusInset
    const list = field.closest('[role="tabpanel"]')
    if (inset !== undefined && list) {
      const pane = list.getBoundingClientRect()
      const start = pane.top + Number(inset)
      if (box.top < start || box.bottom > pane.bottom)
        list.scrollBy({ top: box.top - start, behavior: 'instant' })
      return
    }
    const middle = document.elementFromPoint(
      box.x + box.width / 2,
      box.y + box.height / 2,
    )
    // A long answer can lose its last line even when its middle shows.
    const panel = field.closest('.paper-window')?.getBoundingClientRect()
    const cut =
      panel &&
      box.height <= panel.height &&
      (box.top < panel.top || box.bottom > panel.bottom)
    if (cut || !field.contains(middle))
      field.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: 'instant',
      })
  })
}

// The windows of Headless UI sit beside the page in the document.
onMounted(() => document.addEventListener('focusin', showFocus))
onBeforeUnmount(() => document.removeEventListener('focusin', showFocus))
</script>

<template>
  <div class="paper-page">
    <slot name="notice" />
    <main :class="mainClass"><slot /></main>
    <slot name="navigation" />
  </div>
</template>
