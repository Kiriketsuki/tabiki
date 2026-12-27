<script setup lang="ts">
import FullPhoneDialog from './components/FullPhoneDialog.vue'
import AppShell from './layouts/AppShell.vue'
import InstallPrompt from '@/shared/ui/InstallPrompt.vue'
import DatabaseFailedNotice from '@/shared/ui/DatabaseFailedNotice.vue'
import OfflineBanner from '@/shared/ui/OfflineBanner.vue'
</script>

<template>
  <AppShell>
    <template #notice>
      <OfflineBanner v-if="$route.name !== 'trip-detail'" />
      <DatabaseFailedNotice />
    </template>
    <template #prompt><InstallPrompt /></template>
  </AppShell>
  <FullPhoneDialog />
</template>
