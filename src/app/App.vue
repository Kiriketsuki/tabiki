<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router'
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
      <OfflineBanner />
      <DatabaseFailedNotice />
    </template>
    <template #prompt><InstallPrompt /></template>
  </AppShell>
</template>
