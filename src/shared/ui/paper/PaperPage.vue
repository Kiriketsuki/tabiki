<script setup lang="ts">
defineProps<{ mainClass?: string }>()

/** A browser can stop scrolling as soon as the field is under a sticky row. */
function showFocus(event: FocusEvent): void {
  const field = event.target
  if (!(field instanceof HTMLElement) || !field.matches(':focus-visible'))
    return
  if (!field.closest('form, [role="tabpanel"]')) return
  requestAnimationFrame(() => {
    if (document.activeElement !== field) return
    const box = field.getBoundingClientRect()
    const middle = document.elementFromPoint(
      box.x + box.width / 2,
      box.y + box.height / 2,
    )
    if (!field.contains(middle))
      field.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: 'instant',
      })
  })
}
</script>

<template>
  <div class="paper-page" @focusin="showFocus">
    <slot name="notice" />
    <main :class="mainClass"><slot /></main>
    <slot name="navigation" />
  </div>
</template>
