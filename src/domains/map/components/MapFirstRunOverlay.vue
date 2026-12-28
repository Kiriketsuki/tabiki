<script setup lang="ts">
withDefaults(
  defineProps<{
    visible: boolean
    bottomOffsetPx?: number
    /** A tap brings the map closer first, because a finger covers a region. */
    isFar?: boolean
  }>(),
  {
    bottomOffsetPx: 0,
    isFar: false,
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
      :class="{ 'map-first-run-overlay--far': isFar }"
      :style="{ bottom: `${Math.max(0, bottomOffsetPx)}px` }"
      aria-hidden="true"
    >
      <div class="map-first-run-overlay__inner">
        <div
          v-if="!isFar"
          class="map-first-run-overlay__crosshair"
          aria-hidden="true"
        >
          <span class="map-first-run-overlay__crosshair-h" />
          <span class="map-first-run-overlay__crosshair-v" />
        </div>
        <p class="map-first-run-overlay__copy">
          {{
            isFar
              ? 'Tap where your trip goes to come closer.'
              : 'Tap the map to add your first place.'
          }}
        </p>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.map-first-run-overlay {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: grid;
  place-items: center;
  pointer-events: none;
}

/* The person looks for a place on the map, so the words leave its middle free. */
.map-first-run-overlay--far {
  align-items: end;
  padding-block-end: var(--paper-gap);
}

.map-first-run-overlay__inner {
  display: grid;
  justify-items: center;
  gap: var(--paper-margin);
  padding-inline: var(--paper-margin);
}

/* The mark of a surveyor: a cross at the place that a tap would take. */
.map-first-run-overlay__crosshair {
  position: relative;
  width: calc(2 * var(--paper-margin));
  height: calc(2 * var(--paper-margin));
  color: var(--paper-pen);
}

.map-first-run-overlay__crosshair-h,
.map-first-run-overlay__crosshair-v {
  position: absolute;
  background: currentColor;
}

.map-first-run-overlay__crosshair-h {
  inset-inline: 0;
  inset-block-start: 50%;
  height: calc(var(--paper-unit) / 2);
  translate: 0 -50%;
}

.map-first-run-overlay__crosshair-v {
  inset-block: 0;
  inset-inline-start: 50%;
  width: calc(var(--paper-unit) / 2);
  translate: -50% 0;
}

.map-first-run-overlay__copy {
  padding: var(--paper-gap) var(--paper-margin);
  border: var(--paper-line);
  border-color: var(--paper-quiet);
  background: var(--paper-bg);
  color: var(--paper-ink);
  font: var(--paper-text);
  text-align: center;
}

.map-first-run-overlay--enter-active,
.map-first-run-overlay--leave-active {
  transition: opacity var(--paper-turn) var(--paper-ease);
}

.map-first-run-overlay--enter-from,
.map-first-run-overlay--leave-to {
  opacity: 0;
}
</style>
