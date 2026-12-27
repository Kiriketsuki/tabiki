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
    class="flex flex-wrap items-center gap-3 border-t border-rule bg-card px-3 py-3"
    data-timeline-playback-bar="true"
  >
    <div
      class="flex items-center gap-1 rounded-full border border-border bg-bg px-1 py-1 shadow-sm"
    >
      <button
        type="button"
        class="flex h-9 min-w-[3.5rem] items-center justify-center rounded-full px-2 text-xs font-semibold text-ink-dim transition hover:bg-card hover:text-ink"
        aria-label="Skip backward"
        @click="emit('skip-back')"
      >
        <FieldIcon name="back" /> Back
      </button>
      <button
        type="button"
        class="flex h-10 min-w-[4.5rem] items-center justify-center rounded-full bg-accent-primary px-3 text-sm font-semibold text-on-accent shadow-sm transition hover:brightness-95"
        :aria-label="isPlaying ? 'Pause playback' : 'Play playback'"
        @click="emit('toggle-play')"
      >
        <FieldIcon :name="isPlaying ? 'pause' : 'play'" />
        {{ isPlaying ? 'Pause' : 'Play' }}
      </button>
      <button
        type="button"
        class="flex h-9 min-w-[3.5rem] items-center justify-center rounded-full px-2 text-xs font-semibold text-ink-dim transition hover:bg-card hover:text-ink"
        aria-label="Skip forward"
        @click="emit('skip-forward')"
      >
        <FieldIcon name="next" /> Next
      </button>
      <div class="mx-1 h-5 w-px bg-border" />
      <button
        type="button"
        class="rounded-full px-3 py-1.5 text-xs font-semibold tracking-[0.2em] text-accent-primary transition hover:bg-card"
        aria-label="Cycle playback speed"
        @click="emit('cycle-speed')"
      >
        {{ speedLabel }}
      </button>
    </div>

    <p class="min-w-0 flex-1 truncate text-sm font-medium text-ink-dim">
      {{ readout }}
    </p>

    <div
      class="flex items-center gap-3 rounded-2xl border border-border bg-bg px-3 py-2 shadow-sm"
    >
      <div class="flex min-w-0 flex-col">
        <span
          class="text-[10px] font-semibold uppercase tracking-[0.24em] text-ink-dim"
        >
          Zoom
        </span>
        <span class="text-sm font-semibold text-ink">{{ zoomLevelLabel }}</span>
      </div>

      <input
        class="h-2 w-28 accent-accent-primary"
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
          ? 'border-accent-primary bg-bg text-accent-primary'
          : 'border-ink-dim bg-card text-ink-dim hover:text-ink'
      "
      :aria-pressed="isPinned"
      aria-label="Pin timeline strip"
      @click="emit('toggle-pin')"
    >
      Pin
    </button>
  </div>
</template>
