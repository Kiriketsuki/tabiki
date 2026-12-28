<script setup lang="ts">
import { PaperButton, PaperMessage } from '@/shared/ui/paper'
import { forgetLostWords, wordsWereLost } from '@/shared/unsaved-words'
</script>

<template>
  <PaperMessage v-if="wordsWereLost" class="lost-words" kind="alert">
    The phone closed Tabiki while you wrote. Words that you did not save are
    gone. Your trips are safe.
    <template #action>
      <PaperButton @click="forgetLostWords">OK</PaperButton>
    </template>
  </PaperMessage>
</template>

<style scoped>
/* The same margin and line as the other lines at the top of a page. */
.lost-words {
  flex: none;
  padding: var(--paper-gap) var(--paper-margin);
  border-block-end: var(--paper-line);
}
</style>
