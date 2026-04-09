import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  watch,
  type Ref,
} from 'vue'

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function round(value: number): number {
  return Number(value.toFixed(2))
}

export function buildZoomLevels(maxZoom: number): number[] {
  const normalizedMaxZoom = Math.max(maxZoom, 1)
  return [
    ...new Set([1, 2, 3, normalizedMaxZoom].map((value) => round(value))),
  ].sort((left, right) => left - right)
}

export function calculateTrackWidth(
  containerWidth: number,
  zoom: number,
): number {
  return Math.max(round(containerWidth * Math.max(zoom, 1)), containerWidth, 0)
}

export function windowStartFromScrollLeft(params: {
  readonly scrollLeft: number
  readonly maxScrollLeft: number
  readonly tripStartMs: number
  readonly tripDurationMs: number
  readonly windowDurationMs: number
}): number {
  if (
    params.maxScrollLeft <= 0 ||
    params.tripDurationMs <= params.windowDurationMs
  ) {
    return params.tripStartMs
  }

  const maxWindowOffset = Math.max(
    params.tripDurationMs - params.windowDurationMs,
    0,
  )
  const ratio = clamp(params.scrollLeft / params.maxScrollLeft, 0, 1)
  return round(params.tripStartMs + maxWindowOffset * ratio)
}

export function scrollLeftFromWindowStart(params: {
  readonly windowStartMs: number
  readonly tripStartMs: number
  readonly tripDurationMs: number
  readonly windowDurationMs: number
  readonly maxScrollLeft: number
}): number {
  if (
    params.maxScrollLeft <= 0 ||
    params.tripDurationMs <= params.windowDurationMs
  ) {
    return 0
  }

  const maxWindowOffset = Math.max(
    params.tripDurationMs - params.windowDurationMs,
    0,
  )
  if (maxWindowOffset <= 0) return 0

  const ratio = clamp(
    (params.windowStartMs - params.tripStartMs) / maxWindowOffset,
    0,
    1,
  )

  return round(params.maxScrollLeft * ratio)
}

function closestLevelIndex(levels: readonly number[], zoom: number): number {
  let bestIndex = 0
  let bestDistance = Number.POSITIVE_INFINITY

  levels.forEach((level, index) => {
    const distance = Math.abs(level - zoom)
    if (distance < bestDistance) {
      bestDistance = distance
      bestIndex = index
    }
  })

  return bestIndex
}

export interface UseTimelineZoomOptions {
  readonly scrollElement: Ref<HTMLElement | null>
  readonly tripStartMs: Ref<number>
  readonly tripDurationMs: Ref<number>
  readonly windowStartMs: Ref<number>
  readonly windowDurationMs: Ref<number>
  readonly zoom: Ref<number>
  readonly maxZoom: Ref<number>
  readonly setZoom: (zoom: number) => void
  readonly setWindow: (start: number, end: number) => void
}

export function useTimelineZoom(options: UseTimelineZoomOptions) {
  const containerWidth = ref(0)
  const suppressScrollSync = ref(false)
  let resizeObserver: ResizeObserver | null = null

  const zoomLevels = computed(() => buildZoomLevels(options.maxZoom.value))
  const trackWidth = computed(() =>
    calculateTrackWidth(containerWidth.value, options.zoom.value),
  )
  const maxScrollLeft = computed(() =>
    Math.max(trackWidth.value - containerWidth.value, 0),
  )
  const hasOverflow = computed(() => maxScrollLeft.value > 1)
  const levelIndex = computed(() =>
    closestLevelIndex(zoomLevels.value, options.zoom.value),
  )
  const zoomLabel = computed(() => {
    const value = zoomLevels.value[levelIndex.value] ?? options.zoom.value
    return `${Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1)}x`
  })

  function measureContainer(): void {
    containerWidth.value = options.scrollElement.value?.clientWidth ?? 0
  }

  function releaseScrollSyncLock(): void {
    queueMicrotask(() => {
      suppressScrollSync.value = false
    })
  }

  function syncScrollFromWindow(): void {
    const element = options.scrollElement.value
    if (!element) return

    const nextScrollLeft = scrollLeftFromWindowStart({
      windowStartMs: options.windowStartMs.value,
      tripStartMs: options.tripStartMs.value,
      tripDurationMs: options.tripDurationMs.value,
      windowDurationMs: options.windowDurationMs.value,
      maxScrollLeft: maxScrollLeft.value,
    })

    if (Math.abs(element.scrollLeft - nextScrollLeft) < 1) {
      return
    }

    suppressScrollSync.value = true
    element.scrollLeft = nextScrollLeft
    releaseScrollSyncLock()
  }

  function syncWindowFromScroll(): void {
    const element = options.scrollElement.value
    if (!element) return

    const nextWindowStart = windowStartFromScrollLeft({
      scrollLeft: element.scrollLeft,
      maxScrollLeft: maxScrollLeft.value,
      tripStartMs: options.tripStartMs.value,
      tripDurationMs: options.tripDurationMs.value,
      windowDurationMs: options.windowDurationMs.value,
    })

    options.setWindow(
      nextWindowStart,
      nextWindowStart + options.windowDurationMs.value,
    )
  }

  function handleScroll(): void {
    if (suppressScrollSync.value) return
    syncWindowFromScroll()
  }

  async function setLevelIndex(nextIndex: number): Promise<void> {
    const safeIndex = clamp(nextIndex, 0, zoomLevels.value.length - 1)
    options.setZoom(zoomLevels.value[safeIndex] ?? options.zoom.value)
    await nextTick()
    syncScrollFromWindow()
  }

  function zoomIn(): Promise<void> {
    return setLevelIndex(levelIndex.value + 1)
  }

  function zoomOut(): Promise<void> {
    return setLevelIndex(levelIndex.value - 1)
  }

  function attachResizeObserver(element: HTMLElement | null): void {
    resizeObserver?.disconnect()
    resizeObserver = null

    if (!element) {
      containerWidth.value = 0
      return
    }

    measureContainer()

    if (typeof ResizeObserver === 'undefined') {
      return
    }

    resizeObserver = new ResizeObserver(() => {
      measureContainer()
      syncScrollFromWindow()
    })
    resizeObserver.observe(element)
  }

  watch(
    options.scrollElement,
    (element) => {
      attachResizeObserver(element)
      syncScrollFromWindow()
    },
    { immediate: true },
  )

  watch(
    [
      options.windowStartMs,
      options.windowDurationMs,
      options.tripDurationMs,
      options.zoom,
      containerWidth,
    ],
    () => {
      syncScrollFromWindow()
    },
  )

  onMounted(() => {
    measureContainer()
  })

  onUnmounted(() => {
    resizeObserver?.disconnect()
  })

  return {
    containerWidth,
    trackWidth,
    maxScrollLeft,
    hasOverflow,
    zoomLevels,
    levelIndex,
    zoomLabel,
    handleScroll,
    syncScrollFromWindow,
    syncWindowFromScroll,
    setLevelIndex,
    zoomIn,
    zoomOut,
  }
}
