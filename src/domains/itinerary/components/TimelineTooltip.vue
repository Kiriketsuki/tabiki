<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  visible: boolean
  x: number
  name: string
  subtitle: string
}>()

const style = computed(() => ({
  left: `${props.x}px`,
}))
</script>

<template>
  <div
    class="pointer-events-none absolute bottom-full z-20 mb-3 w-max max-w-[18rem] -translate-x-1/2 rounded-2xl border border-slate-200/80 bg-slate-950 px-3 py-2 text-white shadow-[0_18px_50px_rgba(15,23,42,0.28)] transition duration-(--motion-feedback)"
    :class="visible ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'"
    :style="style"
    role="tooltip"
    data-timeline-tooltip="true"
  >
    <p class="truncate text-sm font-semibold">{{ name }}</p>
    <p class="mt-1 text-xs text-white/70">{{ subtitle }}</p>
    <span
      class="absolute left-1/2 top-full h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-b border-r border-slate-200/80 bg-slate-950"
      aria-hidden="true"
    />
  </div>
</template>
