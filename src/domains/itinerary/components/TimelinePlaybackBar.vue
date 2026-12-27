<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
defineProps<{
  isPlaying: boolean
  speedLabel: string
  readout: string
  zoomLevelLabel: string
  zoomIndex: number
  zoomMaxIndex: number
  isPinned: boolean
}>()

const emit = defineEmits<{
  'toggle-play': []
  'skip-back': []
  'skip-forward': []
  'cycle-speed': []
  'zoom-change': [index: number]
  'toggle-pin': []
}>()

function handleZoomInput(event: Event): void {
  const target = event.target as HTMLInputElement
  emit('zoom-change', Number(target.value))
}
</script>

<template>
  <div
    class="flex flex-wrap items-center gap-3 border-t border-slate-200/80 bg-white/92 px-3 py-3 backdrop-blur"
    data-timeline-playback-bar="true"
  >
    <div
      class="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50/90 px-1 py-1 shadow-sm"
    >
      <button
        type="button"
        class="flex h-9 min-w-[3.5rem] items-center justify-center rounded-full px-2 text-xs font-semibold text-slate-500 transition hover:bg-white hover:text-slate-900"
        aria-label="Skip backward"
        @click="emit('skip-back')"
      >
        <FieldIcon name="back" /> Back
      </button>
      <button
        type="button"
        class="flex h-10 min-w-[4.5rem] items-center justify-center rounded-full bg-slate-900 px-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
        :aria-label="isPlaying ? 'Pause playback' : 'Play playback'"
        @click="emit('toggle-play')"
      >
        <FieldIcon :name="isPlaying ? 'pause' : 'play'" />
        {{ isPlaying ? 'Pause' : 'Play' }}
      </button>
      <button
        type="button"
        class="flex h-9 min-w-[3.5rem] items-center justify-center rounded-full px-2 text-xs font-semibold text-slate-500 transition hover:bg-white hover:text-slate-900"
        aria-label="Skip forward"
        @click="emit('skip-forward')"
      >
        <FieldIcon name="next" /> Next
      </button>
      <div class="mx-1 h-5 w-px bg-slate-200" />
      <button
        type="button"
        class="rounded-full px-3 py-1.5 text-xs font-semibold tracking-[0.2em] text-indigo-600 transition hover:bg-white"
        aria-label="Cycle playback speed"
        @click="emit('cycle-speed')"
      >
        {{ speedLabel }}
      </button>
    </div>

    <p class="min-w-0 flex-1 truncate text-sm font-medium text-slate-600">
      {{ readout }}
    </p>

    <div
      class="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/90 px-3 py-2 shadow-sm"
    >
      <div class="flex min-w-0 flex-col">
        <span
          class="text-[10px] font-semibold uppercase tracking-[0.24em] text-slate-400"
        >
          Zoom
        </span>
        <span class="text-sm font-semibold text-slate-700">{{
          zoomLevelLabel
        }}</span>
      </div>

      <input
        class="h-2 w-28 accent-indigo-600"
        type="range"
        min="0"
        :max="zoomMaxIndex"
        :value="zoomIndex"
        aria-label="Timeline zoom"
        @input="handleZoomInput"
      />
    </div>

    <button
      type="button"
      class="flex h-10 min-w-[3.25rem] items-center justify-center rounded-2xl border px-2 text-sm font-semibold transition"
      :class="
        isPinned
          ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
          : 'border-slate-200 bg-white text-slate-500 hover:text-slate-900'
      "
      :aria-pressed="isPinned"
      aria-label="Pin timeline strip"
      @click="emit('toggle-pin')"
    >
      Pin
    </button>
  </div>
</template>
