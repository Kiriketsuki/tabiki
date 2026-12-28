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
    ariaLabel?: string
  }>(),
  {
    map: null,
    bearing: 0,
    ariaLabel: 'Turn the map to north',
  },
)

const liveBearing = ref(props.bearing)

const rotation = computed(() => -liveBearing.value)
/** A map with north at the top needs no arrow. */
const isTurned = computed(() => Math.abs(liveBearing.value) >= 0.5)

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
    v-show="isTurned"
    type="button"
    class="compass-rosette"
    :aria-label="ariaLabel"
    title="Turn the map to north"
    @click="resetNorth"
  >
    <svg
      viewBox="0 0 24 24"
      class="compass-rosette__svg"
      :style="{ transform: `rotate(${rotation}deg)` }"
      aria-hidden="true"
    >
      <path d="M12 3L18 20L12 16L6 20Z" fill="none" stroke="currentColor" />
      <path d="M12 3L18 20L12 16Z" fill="currentColor" />
    </svg>
    N
  </button>
</template>

<style scoped>
.compass-rosette {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: var(--paper-unit);
  min-width: var(--paper-hit);
  min-height: var(--paper-hit);
  color: var(--paper-ink);
  font: var(--paper-small);
  font-weight: 700;
  cursor: pointer;
}

.compass-rosette__svg {
  width: var(--space-5);
  height: var(--space-5);
}
</style>
