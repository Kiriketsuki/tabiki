import {
  watch,
  toValue,
  onScopeDispose,
  type Ref,
  type ComputedRef,
} from 'vue'

export interface UseDismissibleOverlayOptions {
  readonly isOpen: Ref<boolean> | ComputedRef<boolean>
  readonly onClose: () => void
  readonly rootRef: Ref<HTMLElement | null>
  readonly dismissOn?: readonly ('esc' | 'clickOutside')[]
}

export interface UseDismissibleOverlayReturn {
  readonly close: () => void
}

const DEFAULT_DISMISS_ON: readonly ('esc' | 'clickOutside')[] = [
  'esc',
  'clickOutside',
]

// Module-scoped stack of currently-open overlay roots. Used so that a click
// inside any open overlay never dismisses another overlay via clickOutside,
// and so Escape only dismisses the topmost overlay.
const openOverlayRoots: Array<Ref<HTMLElement | null>> = []

function clickIsInsideAnyOpenOverlay(target: EventTarget | null): boolean {
  for (const ref of openOverlayRoots) {
    const root = toValue(ref)
    if (root && target instanceof Node && root.contains(target)) return true
  }
  return false
}

export function useDismissibleOverlay(
  options: UseDismissibleOverlayOptions,
): UseDismissibleOverlayReturn {
  const { isOpen, onClose, rootRef } = options
  const dismissOn = options.dismissOn ?? DEFAULT_DISMISS_ON

  let cleanups: Array<() => void> = []

  function attachListeners(): void {
    if (typeof document === 'undefined') return

    openOverlayRoots.push(rootRef)
    cleanups.push(() => {
      const idx = openOverlayRoots.lastIndexOf(rootRef)
      if (idx !== -1) openOverlayRoots.splice(idx, 1)
    })

    if (dismissOn.includes('esc')) {
      const onKeydown = (e: KeyboardEvent): void => {
        if (e.key !== 'Escape') return
        // Only the topmost overlay responds to Escape.
        if (openOverlayRoots[openOverlayRoots.length - 1] !== rootRef) return
        onClose()
      }
      document.addEventListener('keydown', onKeydown)
      cleanups.push(() => document.removeEventListener('keydown', onKeydown))
    }

    if (dismissOn.includes('clickOutside')) {
      const onPointerdown = (e: PointerEvent): void => {
        const root = toValue(rootRef)
        if (!root) return
        if (root.contains(e.target as Node)) return
        // Ignore clicks that land inside any other open overlay — those
        // belong to that overlay's own scope, not "outside" ours.
        if (clickIsInsideAnyOpenOverlay(e.target)) return
        onClose()
      }
      document.addEventListener('pointerdown', onPointerdown)
      cleanups.push(
        () => document.removeEventListener('pointerdown', onPointerdown),
      )
    }
  }

  function detachListeners(): void {
    for (const cleanup of cleanups) cleanup()
    cleanups = []
  }

  watch(
    () => toValue(isOpen),
    (open) => {
      detachListeners()
      if (open) attachListeners()
    },
    { immediate: true },
  )

  onScopeDispose(() => {
    detachListeners()
  })

  function close(): void {
    onClose()
  }

  return { close }
}
