<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  forgetLostFiles,
  hasFailedFile,
  lostFiles,
  removeWaitingFile,
  reportFailedFile,
  savingFile,
  waitingFiles,
} from '@/shared/incoming-file'
import { PaperButton, PaperMessage } from '@/shared/ui/paper'

const route = useRoute()
const router = useRouter()
/** The page of the question shows the first file itself. */
const file = computed(() =>
  route.name === 'open-file'
    ? undefined
    : waitingFiles.value.find((one) => one !== savingFile.value),
)
</script>

<template>
  <PaperMessage v-if="hasFailedFile" class="waiting-file" kind="alert">
    A file did not arrive. Go back to the other app and open it with Tabiki
    again.
    <template #action>
      <PaperButton @click="reportFailedFile(false)">OK</PaperButton>
    </template>
  </PaperMessage>
  <PaperMessage v-if="lostFiles.length" class="waiting-file" kind="alert">
    Tabiki closed before <bdi>{{ lostFiles.join(', ') }}</bdi> got a booking.
    Open {{ lostFiles.length === 1 ? 'it' : 'them' }} with Tabiki again.
    <template #action>
      <PaperButton @click="forgetLostFiles">OK</PaperButton>
    </template>
  </PaperMessage>
  <PaperMessage v-if="file" class="waiting-file">
    <bdi>{{ file.name }}</bdi> waits for its booking. Tabiki did not save it
    yet.
    <template #action>
      <PaperButton kind="primary" @click="router.push({ name: 'open-file' })">
        Choose the booking
      </PaperButton>
      <PaperButton @click="removeWaitingFile(file)">Do not keep it</PaperButton>
    </template>
  </PaperMessage>
</template>

<style scoped>
/* The same margin and line as the other lines at the top of a page. */
.waiting-file {
  flex: none;
  padding: var(--paper-gap) var(--paper-margin);
  border-block-end: var(--paper-line);
}
</style>
