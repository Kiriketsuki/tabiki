<script setup lang="ts">
import { PaperButton, PaperMessage } from '@/shared/ui/paper'
import { forgetLostWords, wordsWereLost } from '@/shared/unsaved-words'
</script>

<template>
  <PaperMessage v-if="wordsWereLost" kind="alert">
    The phone closed Tabiki while you wrote. Words that you did not save are
    gone. Your trips are safe.
    <template #action>
      <PaperButton @click="forgetLostWords">OK</PaperButton>
    </template>
  </PaperMessage>
</template>
