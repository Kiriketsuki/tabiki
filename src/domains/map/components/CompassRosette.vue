<script setup lang="ts">
import { cameraDuration } from '@/shared/motion'
import { PERSON_MOVE } from '@/domains/map/utils/person-move'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

type MapLike = {
  getBearing: () => number
  on: (event: string, handler: () => void) => void
  off: (event: string, handler: () => void) => void
  easeTo?: (
    options: {
      bearing?: number
      pitch?: number
      duration?: number
    },
    eventData?: object,
  ) => void
}

const props = withDefaults(
  defineProps<{
    map?: MapLike | null
    bearing?: number
    size?: number
    ariaLabel?: string
  }>(),
  {
    map: null,
    bearing: 0,
    size: 56,
    ariaLabel: 'Compass rosette — points to true north',
  },
)

const liveBearing = ref(props.bearing)

const rotation = computed(() => -liveBearing.value)

const handleRotate = () => {
  const m = props.map
  if (!m) return
  liveBearing.value = m.getBearing()
}

const attach = (m: MapLike | null | undefined) => {
  if (!m) return
  liveBearing.value = m.getBearing()
  m.on('rotate', handleRotate)
}

const detach = (m: MapLike | null | undefined) => {
  if (!m) return
  m.off('rotate', handleRotate)
}

watch(
  () => props.map,
  (next, prev) => {
    detach(prev)
    attach(next)
  },
  { immediate: true },
)

watch(
  () => props.bearing,
  (next) => {
    if (!props.map) liveBearing.value = next
  },
)

onBeforeUnmount(() => detach(props.map))

const resetNorth = () => {
  const m = props.map
  if (!m?.easeTo) return
  m.easeTo(
    { bearing: 0, pitch: 0, duration: cameraDuration('orient') },
    PERSON_MOVE,
  )
}
</script>

<template>
  <button
    type="button"
    class="compass-rosette"
    :style="{ width: `${size}px`, height: `${size}px` }"
    :aria-label="ariaLabel"
    :title="'Reset bearing to north'"
    @click="resetNorth"
  >
    <svg
      viewBox="0 0 100 100"
      xmlns="http://www.w3.org/2000/svg"
      class="compass-rosette__svg"
      :style="{ transform: `rotate(${rotation}deg)` }"
      aria-hidden="true"
    >
      <!-- Outer paper ring -->
      <circle
        cx="50"
        cy="50"
        r="46"
        fill="var(--color-surface)"
        stroke="var(--color-rule)"
        stroke-width="0.8"
      />
      <!-- Inner hairline -->
      <circle
        cx="50"
        cy="50"
        r="40"
        fill="none"
        stroke="var(--color-rule)"
        stroke-width="0.5"
        stroke-dasharray="1 3"
      />

      <!-- Cardinal ticks every 30°: long at N/E/S/W, short elsewhere -->
      <g stroke="var(--color-ink-dim)" stroke-linecap="round">
        <line x1="50" y1="6" x2="50" y2="12" stroke-width="1.2" />
        <line x1="50" y1="88" x2="50" y2="94" stroke-width="1.2" />
        <line x1="6" y1="50" x2="12" y2="50" stroke-width="1.2" />
        <line x1="88" y1="50" x2="94" y2="50" stroke-width="1.2" />
        <g stroke-width="0.6" opacity="0.7">
          <line x1="50" y1="10" x2="50" y2="14" transform="rotate(30 50 50)" />
          <line x1="50" y1="10" x2="50" y2="14" transform="rotate(60 50 50)" />
          <line x1="50" y1="10" x2="50" y2="14" transform="rotate(120 50 50)" />
          <line x1="50" y1="10" x2="50" y2="14" transform="rotate(150 50 50)" />
          <line x1="50" y1="10" x2="50" y2="14" transform="rotate(210 50 50)" />
          <line x1="50" y1="10" x2="50" y2="14" transform="rotate(240 50 50)" />
          <line x1="50" y1="10" x2="50" y2="14" transform="rotate(300 50 50)" />
          <line x1="50" y1="10" x2="50" y2="14" transform="rotate(330 50 50)" />
        </g>
      </g>

      <!-- Needle: north compass-orange, south ink-dim -->
      <path
        d="M50 14 L56 50 L50 54 L44 50 Z"
        fill="var(--color-accent-primary)"
        stroke="var(--color-ink)"
        stroke-width="0.4"
        stroke-linejoin="round"
      />
      <path
        d="M50 86 L56 50 L50 46 L44 50 Z"
        fill="var(--color-ink-dim)"
        stroke="var(--color-ink)"
        stroke-width="0.4"
        stroke-linejoin="round"
        opacity="0.75"
      />

      <!-- Hub -->
      <circle cx="50" cy="50" r="2.4" fill="var(--color-ink)" />
      <circle cx="50" cy="50" r="0.9" fill="var(--color-surface)" />

      <!-- Cardinal letters -->
      <g
        font-family="Georgia, 'Palatino Linotype', serif"
        font-size="8"
        fill="var(--color-ink)"
        text-anchor="middle"
        dominant-baseline="central"
      >
        <text x="50" y="22">N</text>
        <text x="78" y="50">E</text>
        <text x="50" y="78">S</text>
        <text x="22" y="50">W</text>
      </g>
    </svg>
  </button>
</template>

<style scoped>
.compass-rosette {
  display: inline-block;
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  box-shadow: var(--shadow-sm);
  padding: 4px;
  cursor: pointer;
  transition: background-color var(--motion-feedback) var(--ease-standard);
}

.compass-rosette:hover {
  background: var(--color-bg);
}

.compass-rosette:focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 2px;
}

.compass-rosette__svg {
  width: 100%;
  height: 100%;
  display: block;
  transition: transform var(--motion-feedback) var(--ease-linear);
  will-change: transform;
}

@media (prefers-reduced-motion: reduce) {
  .compass-rosette__svg {
    transition: none;
  }
}
</style>
