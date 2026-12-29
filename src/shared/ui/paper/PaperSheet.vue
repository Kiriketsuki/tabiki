<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { useFocusInView } from '../use-focus-in-view'

const props = defineProps<{
  split?: boolean
  fold?: boolean
  followFocus?: boolean
}>()
const sheet = useTemplateRef<HTMLElement>('sheet')
useFocusInView(() => (props.followFocus ? sheet.value : null))
</script>

<template>
  <div
    ref="sheet"
    class="paper-sheet"
    :class="{ 'paper-split': split, 'paper-fold': fold }"
  >
    <slot />
  </div>
</template>
