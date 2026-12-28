<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import './map-tools.css'
import { computed, ref } from 'vue'
import { useDismissibleOverlay } from '@/domains/map/composables/use-dismissible-overlay'
import type { RouteThreadTooltipData } from '@/domains/map/composables/use-route-layer'

const props = defineProps<{
  route: RouteThreadTooltipData | null
}>()

const emit = defineEmits<{ close: [] }>()

const cardRef = ref<HTMLElement | null>(null)

useDismissibleOverlay({
  isOpen: computed(() => props.route !== null),
  onClose: () => emit('close'),
  rootRef: cardRef,
  dismissOn: ['esc'],
})

const MODE_WORDS: Readonly<Record<string, string>> = {
  drive: 'By car',
  walk: 'On foot',
  transit: 'By train or bus',
}

function formatDistance(distanceM: number): string {
  if (distanceM >= 1000) {
    return `${(distanceM / 1000).toFixed(distanceM >= 10000 ? 0 : 1)} km`
  }
  return `${Math.round(distanceM)} m`
}

function formatDuration(durationS: number): string {
  const minutes = Math.max(1, Math.round(durationS / 60))
  if (minutes < 60) return `${minutes} min`

  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return remainingMinutes === 0
    ? `${hours} h`
    : `${hours} h ${remainingMinutes} min`
}
</script>

<template>
  <section
    v-if="route"
    ref="cardRef"
    data-map-card="route"
    data-closes-on-back
    class="map-leaf"
    aria-label="Way to the next stop"
    data-testid="route-card"
  >
    <header>
      <div>
        <small>Way to the next stop</small>
        <strong>
          <FieldIcon
            :name="route.mode === 'transit' ? 'transport' : route.mode"
          />
          {{ MODE_WORDS[route.mode] ?? route.mode }} ·
          {{ formatDistance(route.distance_m) }} ·
          {{ formatDuration(route.duration_s) }}
        </strong>
        <small>
          {{ route.day_label }}
          <span v-if="route.stale"> · Not up to date</span>
          <span v-else-if="route.is_fallback">
            · Straight line, not the real way</span
          >
        </small>
      </div>
      <PaperButton
        kind="quiet"
        class="paper-edge"
        aria-label="Close"
        @click="emit('close')"
      >
        <FieldIcon name="close" />
      </PaperButton>
    </header>
  </section>
</template>
