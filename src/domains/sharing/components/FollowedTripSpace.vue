<script setup lang="ts">
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import FollowedTripFrame from './FollowedTripFrame.vue'

/** Stands on the page while the bar loads. Vue gives it what the bar itself will get. */
defineProps<{ db?: ISqliteAdapter; tripId: string }>()
</script>

<template>
  <FollowedTripFrame :trip-id="tripId" />
</template>
