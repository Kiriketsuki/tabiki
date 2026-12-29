<script setup lang="ts">
import { computed, ref } from 'vue'
import { PaperFold } from '@/shared/ui/paper'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { MarkerFeatureProperties } from '../composables/use-marker-layer'
import type { RouteThreadDataset } from '../composables/use-route-layer'
import { waysForStops } from '../utils/way-words'

const props = defineProps<{
  markers: readonly { properties: MarkerFeatureProperties }[]
  dataset: RouteThreadDataset
  items: readonly PersistedItem[]
}>()

const open = ref(false)
// Read the points before the map puts nearby stops in a group.
const stops = computed(() => props.markers.map(({ properties }) => properties))
const ways = computed(() =>
  waysForStops(
    props.dataset,
    props.items,
    new Set(stops.value.map((stop) => stop.itemId)),
  ),
)
</script>

<template>
  <PaperFold v-model:open="open" label="Stops and ways">
    <ol v-if="open" class="map-stops" role="list" aria-label="Stops and ways">
      <li v-for="stop in stops" :key="stop.itemId">
        <small>{{ stop.dayLabel }} · Stop {{ stop.order }}</small>
        <strong
          ><bdi>{{ stop.itemName }}</bdi></strong
        >
        <p v-if="stop.locationName && stop.locationName !== stop.itemName">
          <bdi>{{ stop.locationName }}</bdi>
        </p>
        <small v-if="stop.locationAddress">{{ stop.locationAddress }}</small>
        <p v-for="(way, index) in ways.get(stop.itemId)" :key="index">
          {{ way }}
        </p>
      </li>
      <li v-for="(way, index) in ways.get('')" :key="'way-' + index">
        {{ way }}
      </li>
    </ol>
  </PaperFold>
</template>

<style scoped>
.map-stops {
  list-style: none;
}

.map-stops li {
  padding-block: var(--paper-gap);
  border-block-end: var(--paper-line);
}
</style>
