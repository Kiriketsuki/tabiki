<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router'
import AddressMove from './components/AddressMove.vue'
import FullPhoneDialog from './components/FullPhoneDialog.vue'
import LostWords from './components/LostWords.vue'
import AppShell from './layouts/AppShell.vue'
import InstallPrompt from '@/shared/ui/InstallPrompt.vue'
import DatabaseFailedNotice from '@/shared/ui/DatabaseFailedNotice.vue'
import OfflineBanner from '@/shared/ui/OfflineBanner.vue'

const route = useRoute()
</script>

<template>
  <RouterView v-if="route.meta.bare" />
  <AppShell v-else>
    <template #notice>
      <OfflineBanner v-if="$route.name !== 'trip-detail'" />
      <LostWords />
      <DatabaseFailedNotice />
      <AddressMove />
    </template>
    <template #prompt><InstallPrompt /></template>
  </AppShell>
  <FullPhoneDialog />
</template>
