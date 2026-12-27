<script setup lang="ts">
import { onUnmounted } from 'vue'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type {
  WaveformModel,
  WaveformTick,
} from '@/domains/itinerary/composables/use-waveform-path'

const props = defineProps<{
  model: WaveformModel
  playheadMs: number
}>()

const emit = defineEmits<{
  'hover-item': [payload: { tick: WaveformTick; localX: number }]
  leave: []
  'select-item': [item: PersistedItem]
  activity: []
}>()

const LONG_PRESS_MS = 400

const uid = Math.random().toString(36).slice(2)
const gradientId = `timeline-gradient-${uid}`
const overlapPatternId = `timeline-overlap-pattern-${uid}`
const clipPathId = `timeline-waveform-clip-${uid}`

const TOUCH_MOVE_THRESHOLD = 8

let longPressTimer: number | null = null
let longPressFired = false
let touchStartX = 0
let touchStartY = 0

function clearLongPress(): void {
  if (longPressTimer != null) {
    window.clearTimeout(longPressTimer)
    longPressTimer = null
  }
}

function localXFromEvent(event: MouseEvent | Touch, svg: Element): number {
  const rect = svg.getBoundingClientRect()

  if (rect.width <= 0) {
    return 0
  }

  return ((event.clientX - rect.left) / rect.width) * props.model.width
}

function handlePointerMove(event: MouseEvent): void {
  emit('activity')

  const localX = localXFromEvent(event, event.currentTarget as Element)
  const tick = props.model.findNearestItemAtX(localX, 18)

  if (!tick) {
    emit('leave')
    return
  }

  emit('hover-item', { tick, localX })
}

function handlePointerLeave(): void {
  emit('leave')
}

function handleClick(event: MouseEvent): void {
  emit('activity')

  const localX = localXFromEvent(event, event.currentTarget as Element)
  const tick = props.model.findNearestItemAtX(localX, 18)
  if (!tick) return

  emit('select-item', tick.item)
}

function handleTouchStart(event: TouchEvent): void {
  if (event.touches.length !== 1) return

  const touch = event.touches[0]
  const svg = event.currentTarget as Element
  const localX = localXFromEvent(touch, svg)

  longPressFired = false
  touchStartX = touch.clientX
  touchStartY = touch.clientY
  clearLongPress()

  longPressTimer = window.setTimeout(() => {
    longPressFired = true
    const tick = props.model.findNearestItemAtX(localX, 18)
    if (tick) {
      emit('hover-item', { tick, localX })
    }
  }, LONG_PRESS_MS)
}

function handleTouchMove(event: TouchEvent): void {
  if (event.touches.length !== 1) return
  const touch = event.touches[0]
  const dx = touch.clientX - touchStartX
  const dy = touch.clientY - touchStartY
  if (dx * dx + dy * dy > TOUCH_MOVE_THRESHOLD * TOUCH_MOVE_THRESHOLD) {
    clearLongPress()
  }
}

function handleTouchEnd(event: TouchEvent): void {
  clearLongPress()

  if (longPressFired) {
    event.preventDefault()
    emit('leave')
    return
  }

  if (event.changedTouches.length !== 1) return

  const touch = event.changedTouches[0]
  const svg = event.currentTarget as Element
  const localX = localXFromEvent(touch, svg)
  const tick = props.model.findNearestItemAtX(localX, 18)
  if (tick) {
    event.preventDefault()
    emit('activity')
    emit('select-item', tick.item)
  }
}

function handleTouchCancel(): void {
  clearLongPress()
  emit('leave')
}

onUnmounted(() => {
  clearLongPress()
})
</script>

<template>
  <svg
    class="block h-full min-w-full overflow-visible"
    :width="model.width"
    :height="model.height"
    :viewBox="`0 0 ${model.width} ${model.height}`"
    role="img"
    aria-label="Trip overview timeline waveform"
    data-timeline-waveform="true"
    @mousemove="handlePointerMove"
    @mouseleave="handlePointerLeave"
    @click="handleClick"
    @touchstart.passive="handleTouchStart"
    @touchmove.passive="handleTouchMove"
    @touchend="handleTouchEnd"
    @touchcancel="handleTouchCancel"
  >
    <defs>
      <linearGradient :id="gradientId" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop
          offset="0%"
          stop-color="var(--color-accent-primary)"
          stop-opacity="0.9"
        />
        <stop
          offset="50%"
          stop-color="var(--color-accent-primary)"
          stop-opacity="0.88"
        />
        <stop
          offset="100%"
          stop-color="var(--color-accent-primary)"
          stop-opacity="0.82"
        />
      </linearGradient>

      <pattern
        :id="overlapPatternId"
        width="8"
        height="8"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <rect
          width="8"
          height="8"
          fill="var(--color-accent-danger)"
          fill-opacity="0.18"
        />
        <line
          x1="0"
          y1="0"
          x2="0"
          y2="8"
          stroke="var(--color-accent-danger)"
          stroke-width="3"
        />
      </pattern>

      <clipPath :id="clipPathId">
        <path :d="model.areaPath" />
      </clipPath>
    </defs>

    <line
      x1="0"
      :x2="model.width"
      :y1="model.baseline"
      :y2="model.baseline"
      stroke="var(--color-rule)"
      stroke-dasharray="4 6"
    />

    <line
      v-for="band in model.dayBands.slice(0, -1)"
      :key="`${band.day.id}:divider`"
      data-day-divider="true"
      :x1="band.dividerX"
      :x2="band.dividerX"
      y1="0"
      :y2="model.height"
      stroke="var(--color-rule)"
      stroke-dasharray="4 6"
    />

    <path :d="model.areaPath" :fill="`url(#${gradientId})`" fill-opacity="1" />

    <path
      :d="model.strokePath"
      fill="none"
      stroke="var(--color-ink-dim)"
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-width="1.5"
    />

    <g :clip-path="`url(#${clipPathId})`">
      <rect
        v-for="zone in model.overlapZones"
        :key="zone.id"
        data-overlap-zone="true"
        :x="zone.startX"
        y="0"
        :width="Math.max(zone.endX - zone.startX, 2)"
        :height="model.height"
        :fill="`url(#${overlapPatternId})`"
      />
    </g>

    <path
      v-for="zone in model.overlapZones"
      :key="`${zone.id}:stroke`"
      :d="zone.strokePath"
      fill="none"
      stroke="var(--color-accent-danger)"
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-width="1.6"
    />

    <line
      v-for="tick in model.ticks"
      :key="tick.item.id"
      data-waveform-tick="true"
      :x1="tick.x"
      :x2="tick.x"
      :y1="model.baseline"
      :y2="tick.y"
      stroke="var(--color-ink-dim)"
      stroke-dasharray="3 4"
      stroke-width="1"
    />

    <line
      :x1="model.xForMs(playheadMs)"
      :x2="model.xForMs(playheadMs)"
      y1="0"
      :y2="model.height"
      stroke="var(--color-ink)"
      stroke-width="2"
    />
  </svg>
</template>
