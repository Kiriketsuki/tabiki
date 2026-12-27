<script setup lang="ts">
import { ref, computed } from 'vue'

interface Props {
  startTime: string
  endTime: string
  durationMinutes: number
  heightPercent: number
}

const props = defineProps<Props>()
const collapsed = ref(false)

const formattedDuration = computed(() => {
  const h = Math.floor(props.durationMinutes / 60)
  const m = props.durationMinutes % 60
  if (h > 0 && m > 0) return `${h}h ${m}m`
  if (h > 0) return `${h}h`
  return `${m}m`
})

const label = computed(() => `Free time · ${formattedDuration.value}`)
const collapsedLabel = computed(() => `${formattedDuration.value} free`)
</script>

<template>
  <div
    class="cursor-pointer transition-[height] duration-(--motion-panel) ease-(--ease-standard) overflow-hidden"
    :style="collapsed ? 'height: 8px' : `height: ${heightPercent}%`"
    :title="`${startTime}–${endTime}`"
    role="button"
    :aria-label="`${label}. Click to ${collapsed ? 'expand' : 'collapse'}.`"
    @click="collapsed = !collapsed"
  >
    <!-- Expanded state -->
    <div
      v-if="!collapsed"
      class="flex h-full min-h-[24px] items-center justify-center"
      :style="{
        border: `1px dashed var(--color-border)`,
        background: `repeating-linear-gradient(
          -45deg,
          transparent,
          transparent 6px,
          oklch(0.6 0.04 75 / 0.06) 6px,
          oklch(0.6 0.04 75 / 0.06) 7px
        )`,
        borderRadius: 'var(--radius-paper)',
      }"
    >
      <span
        class="text-[length:var(--text-xs)] text-[var(--color-ink-dim)] select-none"
        :style="{ fontFamily: 'var(--font-body)' }"
      >
        {{ label }}
      </span>
    </div>

    <!-- Collapsed state -->
    <div
      v-else
      class="flex h-full items-center justify-center"
      :style="{
        borderTop: `1px dashed var(--color-border)`,
        borderBottom: `1px dashed var(--color-border)`,
      }"
    >
      <span
        class="text-[length:var(--text-xs)] text-[var(--color-ink-dim)] select-none"
        :style="{ fontFamily: 'var(--font-body)' }"
      >
        {{ collapsedLabel }}
      </span>
    </div>
  </div>
</template>
