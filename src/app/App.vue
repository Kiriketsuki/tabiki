<script setup lang="ts">
import AppShell from './layouts/AppShell.vue'
import InstallPrompt from '@/shared/ui/InstallPrompt.vue'
import OfflineBanner from '@/shared/ui/OfflineBanner.vue'
</script>

<template>
  <AppShell>
    <template #notice><OfflineBanner /></template>
    <template #prompt><InstallPrompt /></template>
  </AppShell>
</template>
