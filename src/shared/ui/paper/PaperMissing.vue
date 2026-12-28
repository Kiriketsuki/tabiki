<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import PaperTitle from './PaperTitle.vue'

/** The one page for something that is not there: what, why, and one way on. */
defineProps<{
  title: string
  nextStep: string
  to: RouteLocationRaw
  action: string
}>()
</script>

<template>
  <div class="paper-missing" role="alert">
    <PaperTitle :title="title" />
    <p>{{ nextStep }}</p>
    <RouterLink :to="to" class="paper-button" data-kind="primary">
      {{ action }}
    </RouterLink>
  </div>
</template>

<style scoped>
.paper-missing {
  display: grid;
  align-content: start;
  justify-items: start;
  gap: var(--paper-gap);
}

.paper-missing > a {
  margin-block-start: var(--paper-gap);
}
</style>
