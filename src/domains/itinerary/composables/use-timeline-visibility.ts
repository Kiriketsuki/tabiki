import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'

const STORAGE_KEY = 'trkip:timeline-strip:pinned'

function readPinnedState(): boolean {
  try {
    return sessionStorage.getItem(STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

function writePinnedState(pinned: boolean): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, String(pinned))
  } catch {
    // Session persistence is best-effort only.
  }
}

export interface UseTimelineVisibilityOptions {
  readonly scrollTarget: Ref<HTMLElement | null>
  readonly idleMs?: number
  readonly revealOffsetPx?: number
  readonly fastScrollVelocityPxPerMs?: number
}

export function useTimelineVisibility(options: UseTimelineVisibilityOptions) {
  const idleMs = options.idleMs ?? 5_000
  const revealOffsetPx = options.revealOffsetPx ?? 64
  const fastScrollVelocityPxPerMs = options.fastScrollVelocityPxPerMs ?? 1.5

  const isVisible = ref(true)
  const isPinned = ref(readPinnedState())
  const isHovered = ref(false)
  const showHandle = computed(() => !isVisible.value)

  let idleTimer: number | null = null
  let lastScrollTop = 0
  let lastScrollTimestamp = 0
  let detachScrollListener: (() => void) | null = null
  let rafId: number | null = null

  function clearIdleTimer(): void {
    if (idleTimer == null) return
    window.clearTimeout(idleTimer)
    idleTimer = null
  }

  function scheduleIdleHide(): void {
    clearIdleTimer()

    if (isPinned.value || isHovered.value) {
      return
    }

    idleTimer = window.setTimeout(() => {
      if (!isPinned.value && !isHovered.value) {
        isVisible.value = false
      }
    }, idleMs)
  }

  function reveal(): void {
    isVisible.value = true
    scheduleIdleHide()
  }

  function hide(): void {
    if (isPinned.value) return
    clearIdleTimer()
    isVisible.value = false
  }

  function registerActivity(): void {
    reveal()
  }

  function setHovered(nextValue: boolean): void {
    isHovered.value = nextValue
    if (nextValue) {
      reveal()
      return
    }
    scheduleIdleHide()
  }

  function setPinned(nextValue: boolean): void {
    isPinned.value = nextValue
    writePinnedState(nextValue)

    if (nextValue) {
      clearIdleTimer()
      isVisible.value = true
      return
    }

    scheduleIdleHide()
  }

  function togglePinned(): void {
    setPinned(!isPinned.value)
  }

  function handleBottomEdgeMove(event: PointerEvent): void {
    registerActivity()
    if (window.innerHeight - event.clientY <= revealOffsetPx) {
      reveal()
    }
  }

  function handleScroll(): void {
    const target = options.scrollTarget.value
    if (!target) return

    const now = performance.now()
    const nextScrollTop = target.scrollTop

    if (lastScrollTimestamp > 0) {
      const delta = Math.abs(nextScrollTop - lastScrollTop)
      const elapsed = Math.max(now - lastScrollTimestamp, 1)
      const velocity = delta / elapsed

      if (velocity >= fastScrollVelocityPxPerMs) {
        hide()
      } else {
        scheduleIdleHide()
      }
    }

    lastScrollTop = nextScrollTop
    lastScrollTimestamp = now
  }

  function attachScrollTarget(target: HTMLElement | null): void {
    detachScrollListener?.()
    detachScrollListener = null
    lastScrollTop = target?.scrollTop ?? 0
    lastScrollTimestamp = 0

    if (!target) return

    const onScroll = () => handleScroll()
    target.addEventListener('scroll', onScroll, { passive: true })
    detachScrollListener = () => target.removeEventListener('scroll', onScroll)
  }

  watch(
    options.scrollTarget,
    (target) => {
      attachScrollTarget(target)
    },
    { immediate: true },
  )

  function onPointerMove(event: PointerEvent): void {
    if (rafId !== null) return
    rafId = requestAnimationFrame(() => {
      rafId = null
      handleBottomEdgeMove(event)
    })
  }

  onMounted(() => {
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    scheduleIdleHide()
  })

  onUnmounted(() => {
    clearIdleTimer()
    detachScrollListener?.()
    if (rafId !== null) cancelAnimationFrame(rafId)
    window.removeEventListener('pointermove', onPointerMove)
  })

  return {
    isVisible,
    isPinned,
    isHovered,
    showHandle,
    registerActivity,
    reveal,
    hide,
    setHovered,
    setPinned,
    togglePinned,
  }
}
