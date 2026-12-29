<script setup lang="ts">
import { useRouter } from 'vue-router'
import { forgetLink, incomingLink } from '@/shared/incoming-link'
import { PaperButton, PaperMessage } from '@/shared/ui/paper'

const router = useRouter()
</script>

<template>
  <PaperMessage v-if="incomingLink !== null" class="waiting-link">
    A shared trip waits for you.
    <template #action>
      <PaperButton kind="primary" @click="router.push({ name: 'open-link' })">
        Open shared trip
      </PaperButton>
      <PaperButton @click="forgetLink">Not now</PaperButton>
    </template>
  </PaperMessage>
</template>

<style scoped>
.waiting-link {
  flex: none;
  padding: var(--paper-gap) var(--paper-margin);
  border-block-end: var(--paper-line);
}
</style>
