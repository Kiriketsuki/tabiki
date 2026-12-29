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
const lostNames = computed(() =>
  lostFiles.value.map(({ name }) => name).join(', '),
)
/**
 * The page of the question shows the first file itself. During a save, that page still
 * shows the file of the save, so this line must not offer another one.
 */
const file = computed(() =>
  route.name === 'open-file' || savingFile.value
    ? undefined
    : waitingFiles.value[0],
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
  <PaperMessage
    v-if="lostFiles.length"
    class="waiting-file waiting-file--lost"
    kind="alert"
  >
    <span class="waiting-file__words" tabindex="0">
      Tabiki closed while <bdi>{{ lostNames }}</bdi> waited for a booking. Look
      at your bookings first. If a file is not there, open it with Tabiki again.
    </span>
    <template #action>
      <PaperButton @click="forgetLostFiles">OK</PaperButton>
    </template>
  </PaperMessage>
  <PaperMessage v-if="file" class="waiting-file">
    <span class="waiting-file__words" tabindex="0">
      <bdi>{{ file.name }}</bdi> waits for its booking. Tabiki did not save it
      yet.
    </span>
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

/* Long names scroll here, so that the buttons and the page below stay on a small phone. */
.waiting-file__words {
  display: block;
  max-block-size: var(--paper-notice);
  overflow-y: auto;
  overflow-wrap: anywhere;
}

/* On a short screen the largest letters need the space beside OK. */
@media (height < 480px) {
  .waiting-file--lost {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
  }
}
</style>
