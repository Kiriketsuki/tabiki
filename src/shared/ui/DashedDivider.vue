<script setup lang="ts">
/**
 * DashedDivider — hand-drawn divider replacing straight 1px rules.
 *
 * Variants:
 * - `dashed`  · evenly spaced dashes
 * - `waved`   · subtle sine wave in ink
 *
 * Renders as an inline SVG strip at `--color-rule` stroke. Decorative only.
 */

interface DashedDividerProps {
  variant?: 'dashed' | 'waved'
  /** Label read by assistive tech when the rule is semantic. */
  label?: string
}

const props = withDefaults(defineProps<DashedDividerProps>(), {
  variant: 'dashed',
  label: '',
})
</script>

<template>
  <div
    class="dashed-divider"
    :class="`dashed-divider--${props.variant}`"
    :role="props.label ? 'separator' : undefined"
    :aria-label="props.label || undefined"
  >
    <svg
      v-if="props.variant === 'waved'"
      class="dashed-divider__svg"
      preserveAspectRatio="none"
      viewBox="0 0 200 8"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M0 4 Q 10 0, 20 4 T 40 4 T 60 4 T 80 4 T 100 4 T 120 4 T 140 4 T 160 4 T 180 4 T 200 4"
        stroke="var(--color-rule)"
        stroke-width="1"
        fill="none"
      />
    </svg>
  </div>
</template>

<style scoped>
.dashed-divider {
  width: 100%;
  height: 8px;
  display: block;
}

.dashed-divider--dashed {
  border-top: 1px dashed var(--color-rule);
  height: 1px;
}

.dashed-divider--waved {
  height: 8px;
}

.dashed-divider__svg {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
