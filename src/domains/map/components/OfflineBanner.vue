<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
const props = withDefaults(
  defineProps<{
    visible: boolean
    hasOfflineRegion?: boolean
  }>(),
  {
    hasOfflineRegion: false,
  },
)
</script>

<template>
  <Transition
    enter-active-class="transition duration-(--motion-panel) ease-(--ease-enter)"
    enter-from-class="translate-y-2 opacity-0"
    enter-to-class="translate-y-0 opacity-100"
    leave-active-class="transition duration-(--motion-feedback) ease-(--ease-exit)"
    leave-from-class="translate-y-0 opacity-100"
    leave-to-class="translate-y-2 opacity-0"
  >
    <div
      v-if="props.visible"
      class="absolute left-1/2 top-4 z-20 w-[min(92%,32rem)] -translate-x-1/2 border px-4 py-2 text-center text-sm font-medium shadow-[var(--shadow-md)]"
      style="
        border-radius: var(--radius-paper);
        border-color: var(--color-accent-danger);
        background-color: var(--color-surface);
        color: var(--color-accent-danger);
        font-family: var(--font-body);
      "
      role="status"
      aria-live="polite"
    >
      <FieldIcon name="offline" />
      <span v-if="props.hasOfflineRegion">
        Offline mode active. Using downloaded map coverage.
      </span>
      <span v-else>
        Offline mode active. Download a trip region first for reliable tile
        access.
      </span>
    </div>
  </Transition>
</template>
