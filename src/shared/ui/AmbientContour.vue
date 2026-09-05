<script setup lang="ts">
/**
 * AmbientContour — decorative contour-line SVG for empty corners.
 *
 * Parchment + graph aesthetic: topographic contour lines in `--color-rule`,
 * low opacity. Purely presentational; marked `aria-hidden`.
 */

interface AmbientContourProps {
  /** Corner to anchor toward. */
  corner?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
  /** CSS size token (e.g. "160px"). */
  size?: string
  /** Override opacity 0–1. */
  opacity?: number
}

const props = withDefaults(defineProps<AmbientContourProps>(), {
  corner: 'bottom-right',
  size: '180px',
  opacity: 0.5,
})
</script>

<template>
  <svg
    class="ambient-contour"
    :class="`ambient-contour--${props.corner}`"
    :style="{ width: props.size, height: props.size, opacity: props.opacity }"
    viewBox="0 0 200 200"
    fill="none"
    aria-hidden="true"
    focusable="false"
  >
    <g stroke="var(--color-rule)" stroke-width="0.8" fill="none">
      <path d="M10 150 C 50 120, 90 140, 130 110 S 190 80, 200 60" />
      <path d="M0 170 C 40 140, 80 160, 120 130 S 180 100, 200 80" />
      <path d="M-10 190 C 30 160, 70 180, 110 150 S 170 120, 200 100" />
      <path d="M20 130 C 60 100, 100 120, 140 90 S 200 60, 210 40" />
      <path d="M30 110 C 70 80, 110 100, 150 70 S 210 40, 220 20" />
    </g>
    <g
      stroke="var(--color-rule)"
      stroke-width="0.5"
      stroke-dasharray="2 4"
      fill="none"
      opacity="0.7"
    >
      <circle cx="160" cy="50" r="28" />
      <circle cx="160" cy="50" r="52" />
    </g>
  </svg>
</template>

<style scoped>
.ambient-contour {
  position: absolute;
  pointer-events: none;
  user-select: none;
}

.ambient-contour--top-left {
  top: 0;
  left: 0;
  transform: scaleX(-1) scaleY(-1);
}

.ambient-contour--top-right {
  top: 0;
  right: 0;
  transform: scaleY(-1);
}

.ambient-contour--bottom-left {
  bottom: 0;
  left: 0;
  transform: scaleX(-1);
}

.ambient-contour--bottom-right {
  bottom: 0;
  right: 0;
}
</style>
