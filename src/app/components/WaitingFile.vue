<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  hasFailedFile,
  removeWaitingFile,
  reportFailedFile,
  waitingFiles,
} from '@/shared/incoming-file'
import { PaperButton, PaperMessage } from '@/shared/ui/paper'

const route = useRoute()
const router = useRouter()
/** The page of the question shows the first file itself. */
const file = computed(() =>
  route.name === 'open-file' ? undefined : waitingFiles.value[0],
)
</script>

<template>
  <PaperMessage v-if="hasFailedFile" kind="alert">
    A file did not arrive. Go back to the other app and open it with Tabiki
    again.
    <template #action>
      <PaperButton @click="reportFailedFile(false)">OK</PaperButton>
    </template>
  </PaperMessage>
  <PaperMessage v-if="file">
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
