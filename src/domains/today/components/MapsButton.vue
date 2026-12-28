<script setup lang="ts">
import type { StopCard } from '../today-screen'
import MapsLink from './MapsLink.vue'

defineProps<{ stop: StopCard }>()
</script>

<template>
  <MapsLink
    class="today-button today-button--main"
    :place="{ ...stop.location, address: stop.place.address }"
    :stop-name="stop.name"
    :is-near="stop.isNear"
  />
</template>
