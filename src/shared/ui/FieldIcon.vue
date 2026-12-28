<script setup lang="ts">
import { computed } from 'vue'
import '@/assets/icons/motion.css'

const props = defineProps<{ name: string }>()
const files = import.meta.glob<string>('/src/assets/icons/*.svg', {
  eager: true,
  query: '?raw',
  import: 'default',
})
const geometry = computed(() => {
  const svg = files[`/src/assets/icons/${props.name}.svg`]
  return svg?.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>')) ?? ''
})
</script>

<template>
  <!-- Geometry comes exclusively from the checked-in kiconmaker build. -->
  <svg
    viewBox="0 0 24 24"
    width="1em"
    height="1em"
    fill="none"
    stroke="currentColor"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
    v-html="geometry"
  />
</template>

<style scoped>
/* Any rule of a page wins, whatever the order in which the styles load. */
:where(svg) {
  display: inline-block;
  vertical-align: -0.125em;
  flex-shrink: 0;
}
</style>
<style>
@media (prefers-reduced-motion: no-preference) {
  .icon-trigger:is(:hover, :focus-visible) .kim-compass-0,
  svg:hover .kim-compass-0 {
    animation-duration: var(--motion-reveal);
    animation-timing-function: var(--ease-enter);
  }
}
</style>
