<script setup lang="ts">
import { storeToRefs } from 'pinia'
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  toRef,
  watch,
} from 'vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import {
  useWaveformPath,
  type WaveformTick,
} from '@/domains/itinerary/composables/use-waveform-path'
import { useTimelineVisibility } from '@/domains/itinerary/composables/use-timeline-visibility'
import { useTimelineZoom } from '@/domains/itinerary/composables/use-timeline-zoom'
import { useTripViewportStore } from '@/domains/itinerary/stores/trip-viewport-store'
import TimelinePlaybackBar from './TimelinePlaybackBar.vue'
import TimelineTooltip from './TimelineTooltip.vue'
import TimelineWaveform from './TimelineWaveform.vue'

const PLAYBACK_MS_PER_REAL_MS = 900
const STRIP_HANDLE_HEIGHT_PX = 30
const WAVEFORM_HEIGHT_PX = 76

const props = defineProps<{
  days: readonly PersistedDay[]
  itemsByDayId: ReadonlyMap<string, readonly PersistedItem[]>
  scrollTarget: HTMLElement | null
}>()

const emit = defineEmits<{
  'select-item': [item: PersistedItem]
}>()

const viewport = useTripViewportStore()
const {
  tripStart,
  tripEnd,
  tripDuration,
  windowStart,
  windowDuration,
  zoom,
  playhead,
  isPlaying,
  playbackSpeed,
} = storeToRefs(viewport)

const scrollAreaRef = ref<HTMLElement | null>(null)
const tooltipX = ref(0)
const tooltipVisible = ref(false)
const tooltipItem = ref<WaveformTick | null>(null)
const dragStartClientX = ref(0)
const dragStartScrollLeft = ref(0)
const dragActive = ref(false)
const dragMoved = ref(false)
const suppressSelectionUntil = ref(0)

const maxZoom = computed(() => Math.max(props.days.length, 4))
const visibility = useTimelineVisibility({
  scrollTarget: toRef(props, 'scrollTarget'),
})
const zoomControls = useTimelineZoom({
  scrollElement: scrollAreaRef,
  tripStartMs: tripStart,
  tripDurationMs: tripDuration,
  windowStartMs: windowStart,
  windowDurationMs: windowDuration,
  zoom,
  maxZoom,
  setZoom: viewport.setZoom,
  setWindow: viewport.setWindow,
})

const waveformModel = useWaveformPath({
  days: computed(() => props.days),
  itemsByDayId: computed(() => props.itemsByDayId),
  width: computed(() => zoomControls.trackWidth.value),
  height: WAVEFORM_HEIGHT_PX,
})

const stripTransform = computed(() =>
  visibility.isVisible.value
    ? 'translateY(0)'
    : `translateY(calc(100% - ${STRIP_HANDLE_HEIGHT_PX}px))`,
)
const hasTimedItems = computed(() =>
  props.days.some((day) =>
    (props.itemsByDayId.get(day.id) ?? []).some((item) => !!item.time_start),
  ),
)
const speedLabel = computed(() => `${playbackSpeed.value}x`)

const readout = computed(() => {
  const model = waveformModel.value
  if (!hasTimedItems.value) {
    return 'No timed itinerary items'
  }

  if (!model.hasWaveform) {
    return 'Preparing timeline'
  }

  const activeTick = model.findNearestItemAtMs(playhead.value, 90 * 60_000)
  const activeDay =
    model.dayBands.find(
      (band) => playhead.value >= band.startMs && playhead.value < band.endMs,
    ) ?? model.dayBands[model.dayBands.length - 1]

  const timeLabel = new Date(playhead.value).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  })

  if (!activeDay) {
    return timeLabel
  }

  if (!activeTick) {
    return `${activeDay.label} - ${timeLabel}`
  }

  return `${activeDay.label} - ${timeLabel} - ${activeTick.item.name}`
})

function centerViewportOn(ms: number): void {
  const duration = windowDuration.value
  if (duration <= 0) return
  viewport.setWindow(ms - duration / 2, ms + duration / 2)
}

function clearTooltipTimer(): void {
  if (tooltipTimer == null) return
  window.clearTimeout(tooltipTimer)
  tooltipTimer = null
}

function hideTooltip(): void {
  clearTooltipTimer()
  tooltipVisible.value = false
}

const TOOLTIP_HALF_WIDTH_PX = 144

function showTooltip(tick: WaveformTick, _localX: number): void {
  clearTooltipTimer()
  tooltipTimer = window.setTimeout(() => {
    tooltipItem.value = tick
    const rawX = tick.x - (scrollAreaRef.value?.scrollLeft ?? 0)
    const containerWidth =
      scrollAreaRef.value?.clientWidth ?? Number.POSITIVE_INFINITY
    tooltipX.value = Math.min(
      Math.max(rawX, TOOLTIP_HALF_WIDTH_PX),
      containerWidth - TOOLTIP_HALF_WIDTH_PX,
    )
    tooltipVisible.value = true
  }, 150)
}

function handleWaveformHover(payload: {
  tick: WaveformTick
  localX: number
}): void {
  visibility.registerActivity()
  showTooltip(payload.tick, payload.localX)
}

function handleWaveformLeave(): void {
  hideTooltip()
}

function handleWaveformSelect(item: PersistedItem): void {
  if (performance.now() < suppressSelectionUntil.value) {
    return
  }

  visibility.registerActivity()
  emit('select-item', item)
}

function handleTogglePlay(): void {
  visibility.registerActivity()

  if (playhead.value >= tripEnd.value) {
    viewport.setPlayhead(tripStart.value)
  }

  viewport.togglePlay()
}

function jumpToNearestItem(direction: -1 | 1): void {
  const items = waveformModel.value.timedItems
  if (items.length === 0) return

  const candidate =
    direction > 0
      ? items.find((item) => item.startMs > playhead.value + 60_000)
      : items
          .slice()
          .reverse()
          .find((item) => item.startMs < playhead.value - 60_000)

  const targetMs =
    candidate?.startMs ??
    (direction > 0 ? items[items.length - 1].startMs : items[0].startMs)
  viewport.setPlayhead(targetMs)
  centerViewportOn(targetMs)
}

function handleSkipBack(): void {
  visibility.registerActivity()
  jumpToNearestItem(-1)
}

function handleSkipForward(): void {
  visibility.registerActivity()
  jumpToNearestItem(1)
}

function handleCycleSpeed(): void {
  visibility.registerActivity()
  viewport.cycleSpeed()
}

function handleZoomChange(index: number): void {
  visibility.registerActivity()
  void zoomControls.setLevelIndex(index)
}

function handleTogglePin(): void {
  visibility.togglePinned()
}

function handlePointerDown(event: PointerEvent): void {
  if (!zoomControls.hasOverflow.value || !scrollAreaRef.value) {
    return
  }

  dragActive.value = true
  dragMoved.value = false
  dragStartClientX.value = event.clientX
  dragStartScrollLeft.value = scrollAreaRef.value.scrollLeft
  scrollAreaRef.value.setPointerCapture(event.pointerId)
  visibility.registerActivity()
}

function handlePointerMove(event: PointerEvent): void {
  if (!dragActive.value || !scrollAreaRef.value) {
    return
  }

  const delta = event.clientX - dragStartClientX.value
  dragMoved.value = dragMoved.value || Math.abs(delta) > 4
  scrollAreaRef.value.scrollLeft = dragStartScrollLeft.value - delta
  visibility.registerActivity()
}

function handlePointerUp(event: PointerEvent): void {
  if (!dragActive.value || !scrollAreaRef.value) {
    return
  }

  if (scrollAreaRef.value.hasPointerCapture(event.pointerId)) {
    scrollAreaRef.value.releasePointerCapture(event.pointerId)
  }

  dragActive.value = false

  if (dragMoved.value) {
    suppressSelectionUntil.value = performance.now() + 120
  }
}

function handleKeyboardShortcuts(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null
  if (
    target?.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName ?? '')
  ) {
    return
  }

  if (event.key === ' ') {
    event.preventDefault()
    handleTogglePlay()
    return
  }

  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    handleSkipBack()
    return
  }

  if (event.key === 'ArrowRight') {
    event.preventDefault()
    handleSkipForward()
    return
  }

  if (event.key === '+' || event.key === '=') {
    event.preventDefault()
    visibility.registerActivity()
    void zoomControls.zoomIn()
    return
  }

  if (event.key === '-') {
    event.preventDefault()
    visibility.registerActivity()
    void zoomControls.zoomOut()
  }
}

function stopPlaybackOnBlur(): void {
  if (isPlaying.value) {
    viewport.togglePlay()
  }
}

let tooltipTimer: number | null = null
let rafId: number | null = null
let lastFrameAt = 0

function stopPlaybackLoop(): void {
  if (rafId == null) return
  window.cancelAnimationFrame(rafId)
  rafId = null
  lastFrameAt = 0
}

function startPlaybackLoop(): void {
  if (rafId != null) return

  const tick = (frameTime: number) => {
    if (!isPlaying.value) {
      stopPlaybackLoop()
      return
    }

    if (lastFrameAt === 0) {
      lastFrameAt = frameTime
    }

    const delta = frameTime - lastFrameAt
    lastFrameAt = frameTime
    viewport.advancePlayhead(delta * PLAYBACK_MS_PER_REAL_MS)
    rafId = window.requestAnimationFrame(tick)
  }

  rafId = window.requestAnimationFrame(tick)
}

watch(isPlaying, (playing) => {
  if (playing) {
    startPlaybackLoop()
  } else {
    stopPlaybackLoop()
  }
})

watch(
  hasTimedItems,
  async (available) => {
    if (!available) return

    if (zoom.value === 1 && props.days.length > 1) {
      viewport.setZoom(Math.min(2, maxZoom.value))
      await nextTick()
      zoomControls.syncScrollFromWindow()
    }
  },
  { immediate: true },
)

onMounted(() => {
  window.addEventListener('keydown', handleKeyboardShortcuts)
  window.addEventListener('blur', stopPlaybackOnBlur)
})

onUnmounted(() => {
  clearTooltipTimer()
  stopPlaybackLoop()
  window.removeEventListener('keydown', handleKeyboardShortcuts)
  window.removeEventListener('blur', stopPlaybackOnBlur)
})
</script>

<template>
  <div
    v-if="hasTimedItems"
    class="absolute inset-x-4 bottom-4 z-40"
    data-timeline-strip="true"
    @mouseenter="visibility.setHovered(true)"
    @mouseleave="visibility.setHovered(false)"
  >
    <section
      class="overflow-hidden rounded-[2rem] border border-white/70 bg-[linear-gradient(180deg,rgba(15,23,42,0.02),rgba(255,255,255,0.96)_12%,rgba(255,255,255,0.94)_100%)] shadow-[0_24px_70px_rgba(15,23,42,0.18)] ring-1 ring-slate-900/6 backdrop-blur-xl transition-transform duration-(--motion-panel)"
      :style="{ transform: stripTransform }"
    >
      <div class="flex justify-center pt-1">
        <button
          type="button"
          class="rounded-full border border-slate-200 bg-white/88 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.32em] text-slate-500 shadow-sm transition hover:text-slate-900"
          aria-label="Reveal timeline strip"
          @click="visibility.reveal()"
        >
          Timeline
        </button>
      </div>

      <div class="px-4 pb-4 pt-3">
        <div
          class="relative overflow-hidden rounded-[1.6rem] border border-slate-200/80 bg-slate-950 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
        >
          <div
            class="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-slate-950 via-slate-950/80 to-transparent"
          />
          <div
            class="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-slate-950 via-slate-950/80 to-transparent"
          />

          <div class="relative px-3 pt-3">
            <TimelineTooltip
              v-if="tooltipItem"
              :visible="tooltipVisible"
              :x="tooltipX"
              :name="tooltipItem.item.name"
              :subtitle="tooltipItem.timeRangeLabel"
            />
          </div>

          <div
            ref="scrollAreaRef"
            class="overflow-x-auto overflow-y-visible px-3 pb-3 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            :class="
              zoomControls.hasOverflow.value
                ? 'cursor-grab active:cursor-grabbing'
                : ''
            "
            @scroll="zoomControls.handleScroll"
            @pointerdown="handlePointerDown"
            @pointermove="handlePointerMove"
            @pointerup="handlePointerUp"
            @pointercancel="handlePointerUp"
          >
            <div :style="{ width: `${zoomControls.trackWidth.value}px` }">
              <div class="h-[76px]">
                <TimelineWaveform
                  :model="waveformModel"
                  :playhead-ms="playhead"
                  @activity="visibility.registerActivity()"
                  @hover-item="handleWaveformHover"
                  @leave="handleWaveformLeave"
                  @select-item="handleWaveformSelect"
                />
              </div>

              <div class="mt-1 flex border-t border-white/10 pt-2">
                <div
                  v-for="band in waveformModel.dayBands"
                  :key="band.day.id"
                  class="shrink-0 px-1 text-center"
                  :style="{ width: `${band.endX - band.startX}px` }"
                >
                  <p
                    class="truncate text-[10px] font-semibold uppercase tracking-[0.28em]"
                    :class="
                      playhead >= band.startMs && playhead < band.endMs
                        ? 'text-white'
                        : 'text-white/45'
                    "
                  >
                    {{ band.label }}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <TimelinePlaybackBar
          :is-playing="isPlaying"
          :speed-label="speedLabel"
          :readout="readout"
          :zoom-level-label="zoomControls.zoomLabel.value"
          :zoom-index="zoomControls.levelIndex.value"
          :zoom-max-index="zoomControls.zoomLevels.value.length - 1"
          :is-pinned="visibility.isPinned.value"
          @toggle-play="handleTogglePlay"
          @skip-back="handleSkipBack"
          @skip-forward="handleSkipForward"
          @cycle-speed="handleCycleSpeed"
          @zoom-change="handleZoomChange"
          @toggle-pin="handleTogglePin"
        />
      </div>
    </section>
  </div>
</template>
