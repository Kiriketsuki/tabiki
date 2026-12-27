<script setup lang="ts">
import { computed } from 'vue'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { mapsLink, phoneKind } from '../maps-link'
import type { StopCard } from '../today-screen'

const props = defineProps<{ stop: StopCard }>()

const link = computed(() =>
  mapsLink(
    { ...props.stop.location, address: props.stop.place.address },
    props.stop.name,
    phoneKind(navigator.userAgent, navigator.maxTouchPoints),
  ),
)
// A geo link opens the map app itself. A new tab would stay behind, empty.
const target = computed(() =>
  link.value?.startsWith('https:') ? '_blank' : undefined,
)
</script>

<template>
  <a
    v-if="link"
    class="today-button today-button--main"
    :href="link"
    :target="target"
    rel="noopener noreferrer"
  >
    <FieldIcon name="route" />
    Open in Maps
  </a>
</template>
