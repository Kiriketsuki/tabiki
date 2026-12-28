<script setup lang="ts">
defineProps<{
  steps: readonly string[]
  /** Safari deletes the trips after some weeks, and the home screen is safe. */
  isSafer: boolean
}>()
</script>

<template>
  <section class="home-screen-steps">
    <h2 class="home-screen-steps__title">Home screen</h2>
    <p>
      Put Tabiki on your home screen. Then it opens like an app.
      <template v-if="isSafer">
        Safari does not delete your trips there.
      </template>
    </p>
    <ol>
      <li v-for="step in steps" :key="step">{{ step }}</li>
    </ol>
  </section>
</template>

<style scoped>
.home-screen-steps {
  display: grid;
  gap: var(--paper-gap);
  align-content: start;
}

.home-screen-steps.paper-fold {
  padding-block-start: var(--paper-margin);
}

.home-screen-steps__title {
  font: var(--paper-text);
  font-weight: 700;
}

.home-screen-steps ol {
  padding-inline-start: var(--paper-section);
  list-style: revert;
}
</style>
