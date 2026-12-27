<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useSlots, watch } from 'vue'
import { usePreferencesStore } from '@/shared/stores/preferences-store'

const MAP_STRIP_COLLAPSED_HEIGHT = 12

const preferences = usePreferencesStore()
const slots = useSlots()

const panelRef = ref<HTMLElement | null>(null)
const panelHeight = ref(preferences.mapStripHeight)
const availableHeight = ref(preferences.mapStripHeight)
const isDragging = ref(false)

let startHeight = preferences.mapStripHeight
let startClientY = 0
let resizeObserver: ResizeObserver | null = null

function clampHeight(height: number): number {
  const maxHeight = Math.max(MAP_STRIP_COLLAPSED_HEIGHT, availableHeight.value)
  return Math.max(
    MAP_STRIP_COLLAPSED_HEIGHT,
    Math.min(Math.round(height), maxHeight),
  )
}

function persistHeight(height: number): void {
  preferences.setMapStripHeight(clampHeight(height))
}

function syncAvailableHeight(): void {
  const parentHeight = panelRef.value?.parentElement?.clientHeight || 0
  const parentTop =
    panelRef.value?.parentElement?.getBoundingClientRect().top ?? 0
  const viewportHeight = window.innerHeight - parentTop
  const nextHeight = Math.max(parentHeight, viewportHeight)
  availableHeight.value = Math.max(
    MAP_STRIP_COLLAPSED_HEIGHT,
    Math.round(nextHeight),
  )
  panelHeight.value = clampHeight(panelHeight.value)
}

function setCollapsed(): void {
  panelHeight.value = MAP_STRIP_COLLAPSED_HEIGHT
  persistHeight(panelHeight.value)
}

function setPartial(): void {
  syncAvailableHeight()
  panelHeight.value = clampHeight(Math.round(availableHeight.value * 0.3))
  persistHeight(panelHeight.value)
}

function setFullscreen(): void {
  syncAvailableHeight()
  panelHeight.value = clampHeight(availableHeight.value)
  persistHeight(panelHeight.value)
}

function handlePointerMove(event: PointerEvent): void {
  if (!isDragging.value) return
  const deltaY = startClientY - event.clientY
  panelHeight.value = clampHeight(startHeight + deltaY)
}

function stopDragging(): void {
  if (!isDragging.value) return
  isDragging.value = false
  persistHeight(panelHeight.value)
  window.removeEventListener('pointermove', handlePointerMove)
  window.removeEventListener('pointerup', stopDragging)
}

function handlePointerDown(event: PointerEvent): void {
  event.preventDefault()
  syncAvailableHeight()
  isDragging.value = true
  startHeight = panelHeight.value
  startClientY = event.clientY
  window.addEventListener('pointermove', handlePointerMove)
  window.addEventListener('pointerup', stopDragging)
}

function handleHandleClick(): void {
  if (isCollapsed.value) {
    setPartial()
  }
}

const panelState = computed(() => {
  if (panelHeight.value <= MAP_STRIP_COLLAPSED_HEIGHT + 4) return 'collapsed'
  if (panelHeight.value >= availableHeight.value - 4) return 'fullscreen'
  return 'partial'
})
const isCollapsed = computed(() => panelState.value === 'collapsed')
const isPartial = computed(() => panelState.value === 'partial')
const isFullscreen = computed(() => panelState.value === 'fullscreen')
const hasDefaultSlot = computed(() => typeof slots.default === 'function')
const panelEyebrow = computed(() =>
  hasDefaultSlot.value ? 'Interactive Map' : 'Map Strip',
)
const panelTitle = computed(() =>
  hasDefaultSlot.value ? 'Spatial trip view' : 'Spatial context placeholder',
)

const panelStyle = computed(() => ({
  height: `${panelHeight.value}px`,
}))

watch(
  () => preferences.mapStripHeight,
  (height) => {
    if (isDragging.value) return
    panelHeight.value = clampHeight(height)
  },
)

onMounted(() => {
  syncAvailableHeight()
  panelHeight.value = clampHeight(preferences.mapStripHeight)
  requestAnimationFrame(syncAvailableHeight)

  const parent = panelRef.value?.parentElement
  if (parent) {
    resizeObserver = new ResizeObserver(() => {
      syncAvailableHeight()
    })
    resizeObserver.observe(parent)
  }

  window.addEventListener('resize', syncAvailableHeight)
})

onUnmounted(() => {
  resizeObserver?.disconnect()
  window.removeEventListener('resize', syncAvailableHeight)
  window.removeEventListener('pointermove', handlePointerMove)
  window.removeEventListener('pointerup', stopDragging)
})
</script>

<template>
  <section
    ref="panelRef"
    class="shrink-0 overflow-hidden rounded-t-[1.75rem] border border-slate-200/80 bg-slate-950 text-slate-100 shadow-[0_-18px_40px_rgba(15,23,42,0.22)]"
    :class="isDragging ? '' : 'transition-[height] duration-(--motion-panel)'"
    data-map-panel="true"
    :data-state="panelState"
    :style="panelStyle"
  >
    <button
      type="button"
      class="flex h-3 w-full cursor-row-resize items-center justify-center bg-white/8 hover:bg-white/14"
      aria-label="Resize map strip"
      data-map-handle="true"
      @pointerdown="handlePointerDown"
      @click="handleHandleClick"
    >
      <span class="h-1 w-16 rounded-full bg-white/50" />
    </button>

    <div
      v-if="panelState !== 'collapsed'"
      class="flex h-[calc(100%-12px)] flex-col bg-[radial-gradient(circle_at_top,_rgba(14,165,233,0.22),_transparent_45%),linear-gradient(180deg,_rgba(15,23,42,0.98),_rgba(15,23,42,0.9))]"
    >
      <header
        class="flex items-center justify-between border-b border-white/10 px-4 py-3"
      >
        <div>
          <p
            class="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-200/75"
          >
            {{ panelEyebrow }}
          </p>
          <h2 class="text-base font-semibold text-white">{{ panelTitle }}</h2>
        </div>

        <div class="flex items-center gap-2 text-xs font-medium">
          <button
            type="button"
            class="rounded-full border px-3 py-1.5 transition-colors"
            data-map-action="collapse"
            :class="
              isCollapsed
                ? 'border-sky-300/60 bg-sky-400/15 text-white'
                : 'border-white/15 bg-white/5 text-slate-200 hover:border-white/25 hover:bg-white/10'
            "
            @click="setCollapsed"
          >
            Collapse
          </button>
          <button
            type="button"
            class="rounded-full border px-3 py-1.5 transition-colors"
            data-map-action="partial"
            :class="
              isPartial
                ? 'border-sky-300/60 bg-sky-400/15 text-white'
                : 'border-white/15 bg-white/5 text-slate-200 hover:border-white/25 hover:bg-white/10'
            "
            @click="setPartial"
          >
            Partial
          </button>
          <button
            type="button"
            class="rounded-full border px-3 py-1.5 transition-colors"
            data-map-action="fullscreen"
            :class="
              isFullscreen
                ? 'border-sky-300/60 bg-sky-400/15 text-white'
                : 'border-white/15 bg-white/5 text-slate-200 hover:border-white/25 hover:bg-white/10'
            "
            @click="setFullscreen"
          >
            Fullscreen
          </button>
        </div>
      </header>

      <div class="relative min-h-0 flex-1">
        <slot
          :panel-state="panelState"
          :is-collapsed="isCollapsed"
          :is-partial="isPartial"
          :is-fullscreen="isFullscreen"
        >
          <div class="flex h-full items-center justify-center px-6 py-8">
            <div
              class="w-full max-w-xl rounded-[1.75rem] border border-dashed border-white/20 bg-white/6 px-6 py-10 text-center"
            >
              <p
                class="text-xs font-semibold uppercase tracking-[0.26em] text-sky-200/70"
              >
                Epic 3
              </p>
              <h3 class="mt-3 text-2xl font-semibold text-white">
                Map coming in Epic 3
              </h3>
              <p class="mt-3 text-sm leading-6 text-slate-300">
                This strip is already resize-aware and persists its height. The
                live map renderer will replace this placeholder without changing
                the surrounding layout contract.
              </p>
            </div>
          </div>
        </slot>
      </div>
    </div>
  </section>
</template>
