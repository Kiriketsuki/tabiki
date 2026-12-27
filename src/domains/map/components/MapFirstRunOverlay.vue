<script setup lang="ts">
withDefaults(
  defineProps<{
    visible: boolean
    bottomOffsetPx?: number
  }>(),
  {
    bottomOffsetPx: 0,
  },
)
</script>

<template>
  <Transition
    enter-active-class="map-first-run-overlay--enter-active"
    enter-from-class="map-first-run-overlay--enter-from"
    enter-to-class="map-first-run-overlay--enter-to"
    leave-active-class="map-first-run-overlay--leave-active"
    leave-from-class="map-first-run-overlay--leave-from"
    leave-to-class="map-first-run-overlay--leave-to"
  >
    <div
      v-if="visible"
      class="map-first-run-overlay"
      :style="{ bottom: `${Math.max(0, bottomOffsetPx)}px` }"
      aria-hidden="true"
    >
      <div class="map-first-run-overlay__inner">
        <div class="map-first-run-overlay__crosshair" aria-hidden="true">
          <span class="map-first-run-overlay__crosshair-h" />
          <span class="map-first-run-overlay__crosshair-v" />
          <span class="map-first-run-overlay__crosshair-ring" />
        </div>
        <p class="map-first-run-overlay__copy">
          Tap anywhere to drop your first destination.
        </p>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.map-first-run-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
}

.map-first-run-overlay__inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
  pointer-events: none;
}

/* Crosshair */
.map-first-run-overlay__crosshair {
  position: relative;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  animation: crosshair-pulse var(--motion-pulse) var(--ease-standard) infinite;
}

.map-first-run-overlay__crosshair-h,
.map-first-run-overlay__crosshair-v {
  position: absolute;
  background: var(--color-accent-primary);
  border-radius: var(--radius-ink);
}

.map-first-run-overlay__crosshair-h {
  top: 50%;
  left: 0;
  right: 0;
  height: 1.5px;
  transform: translateY(-50%);
}

.map-first-run-overlay__crosshair-v {
  left: 50%;
  top: 0;
  bottom: 0;
  width: 1.5px;
  transform: translateX(-50%);
}

.map-first-run-overlay__crosshair-ring {
  position: absolute;
  inset: 6px;
  border: 1.5px solid var(--color-accent-primary);
  border-radius: var(--radius-pill);
  opacity: 0.65;
}

@keyframes crosshair-pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.6;
    transform: scale(1.15);
  }
}

/* Copy pill */
.map-first-run-overlay__copy {
  margin: 0;
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-paper);
  background: color-mix(in oklab, var(--color-ink) 82%, transparent);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-on-accent);
  text-align: center;
  line-height: 1.4;
  max-width: 260px;
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}

/* Transition classes */
.map-first-run-overlay--enter-active,
.map-first-run-overlay--leave-active {
  transition: opacity var(--motion-panel) var(--ease-standard);
}

.map-first-run-overlay--enter-from,
.map-first-run-overlay--leave-to {
  opacity: 0;
}

.map-first-run-overlay--enter-to,
.map-first-run-overlay--leave-from {
  opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
  .map-first-run-overlay__crosshair {
    animation: none;
  }

  .map-first-run-overlay--enter-active,
  .map-first-run-overlay--leave-active {
    transition: none;
  }
}
</style>
