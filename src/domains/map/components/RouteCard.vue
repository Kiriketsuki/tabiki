<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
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
    class="route-card pointer-events-auto flex items-start justify-between gap-4 border p-4 text-sm shadow-[var(--shadow-md)]"
    aria-label="Way to the next stop"
    data-testid="route-card"
  >
    <div>
      <p class="route-card__eyebrow">
        <FieldIcon name="route" /> Way to the next stop
      </p>
      <p class="mt-1 font-semibold">
        <span class="route-card__figure"
          ><FieldIcon
            :name="route.mode === 'transit' ? 'transport' : route.mode"
          />
          {{ MODE_WORDS[route.mode] ?? route.mode }}</span
        >
        ·
        <span class="route-card__figure">{{
          formatDistance(route.distance_m)
        }}</span>
        ·
        <span class="route-card__figure"
          ><FieldIcon name="clock" />
          {{ formatDuration(route.duration_s) }}</span
        >
      </p>
      <p class="route-card__day mt-1">
        {{ route.day_label }}
        <span v-if="route.stale"> · Not up to date</span>
        <span v-else-if="route.is_fallback">
          · Straight line, not the real way</span
        >
      </p>
    </div>

    <button
      type="button"
      class="route-card__close shrink-0 border px-3 py-1.5 text-sm transition-colors"
      aria-label="Close"
      @click="emit('close')"
    >
      <FieldIcon name="close" /> Close
    </button>
  </section>
</template>

<style scoped>
.route-card {
  border-color: var(--color-border);
  border-radius: var(--radius-modal);
  background: var(--color-surface);
  color: var(--color-ink);
  font-family: var(--font-body);
}

.route-card__eyebrow {
  color: var(--color-accent-primary);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.24em;
  text-transform: uppercase;
}

.route-card__figure {
  color: var(--color-pencil);
  font-family: var(--font-mono);
}

.route-card__day {
  color: var(--color-ink-dim);
}

.route-card__close {
  border-color: var(--color-edge);
  border-radius: var(--radius-stamp);
}

.route-card__close:hover {
  background: var(--color-bg);
}
</style>
