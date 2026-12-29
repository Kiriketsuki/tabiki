<script setup lang="ts">
import { defineAsyncComponent, onErrorCaptured, ref } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import { logger } from '@/shared/logger'
import { recordFault } from '@/shared/report-log'
import {
  PaperButton,
  PaperPage,
  PaperSheet,
  PaperTitle,
} from '@/shared/ui/paper'
import AddressMove from './components/AddressMove.vue'
import FullPhoneDialog from './components/FullPhoneDialog.vue'
import ReportButton from './components/ReportButton.vue'
import LostWords from './components/LostWords.vue'
import WaitingFile from './components/WaitingFile.vue'
import WaitingLink from './components/WaitingLink.vue'
import AppShell from './layouts/AppShell.vue'
import InstallPrompt from '@/shared/ui/InstallPrompt.vue'
import DatabaseFailedNotice from '@/shared/ui/DatabaseFailedNotice.vue'
import OfflineBanner from '@/shared/ui/OfflineBanner.vue'

const route = useRoute()
const failed = ref(false)
const working = ref(false)
// The buttons for trips need the backup and sharing code only after a failure.
const RecoveryActions = defineAsyncComponent(
  () => import('./components/RecoveryActions.vue'),
)

onErrorCaptured((reason, source) => {
  // A page or a dialog can handle its own errors without losing the frame.
  if (source?.$.type !== AppShell) return
  failed.value = true
  recordFault('fault:frame')
  logger.error('[app] the frame did not open', reason)
  return false
})

function reload() {
  window.location.reload()
}
</script>

<template>
  <RouterView v-if="route.meta.bare" />
  <PaperPage v-else-if="failed">
    <PaperSheet class="recovery">
      <div role="alert">
        <PaperTitle title="Tabiki could not open this page." />
        <p>Your trips are still on this device.</p>
      </div>
      <PaperButton kind="primary" :disabled="working" @click="reload">
        Try again
      </PaperButton>
      <ReportButton :disabled="working" />
      <RecoveryActions v-model:working="working" />
    </PaperSheet>
  </PaperPage>
  <AppShell v-else>
    <template #notice>
      <OfflineBanner v-if="$route.name !== 'trip-detail'" />
      <LostWords />
      <DatabaseFailedNotice />
      <WaitingFile />
      <WaitingLink />
      <AddressMove />
    </template>
    <template #prompt><InstallPrompt /></template>
  </AppShell>
  <FullPhoneDialog v-if="!failed" />
</template>

<style scoped>
.recovery {
  padding-block-end: calc(var(--paper-margin) + var(--safe-bottom));
}
</style>
