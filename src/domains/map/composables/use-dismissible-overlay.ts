import {
  watch,
  toValue,
  onScopeDispose,
  nextTick,
  type Ref,
  type ComputedRef,
} from 'vue'
import { hasWindowAbove } from '@/shared/top-part'

export interface UseDismissibleOverlayOptions {
  readonly isOpen: Ref<boolean> | ComputedRef<boolean>
  readonly onClose: () => void
  readonly rootRef: Ref<HTMLElement | null>
  readonly dismissOn?: readonly ('esc' | 'clickOutside')[]
}

export interface UseDismissibleOverlayReturn {
  readonly close: () => void
}

/** A map card has no backdrop. A person can still tap another pin. */
export function useMapCard(
  rootRef: Ref<HTMLElement | null>,
  isOpen: ComputedRef<boolean>,
  onClose: () => void,
): void {
  useDismissibleOverlay({ rootRef, isOpen, onClose, dismissOn: ['esc'] })
  watch(
    isOpen,
    async (open, _previous, onCloseCard) => {
      if (!open || typeof document === 'undefined') return
      const opener = document.activeElement
      onCloseCard(() => {
        rootRef.value?.removeEventListener('keydown', stayInCard)
        // A tap on another tab can also close a card.
        const active = document.activeElement
        if (
          active &&
          active !== document.body &&
          !rootRef.value?.contains(active)
        )
          return
        if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
      })
      await nextTick()
      if (!isOpen.value) return
      rootRef.value?.addEventListener('keydown', stayInCard)
      rootRef.value?.focus({ preventScroll: true })
    },
    { immediate: true },
  )
}

/** Tab reaches the search fields as well as the buttons of a map card. */
export function stayInCard(event: KeyboardEvent): void {
  if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey)
    return
  const card = event.currentTarget as HTMLElement
  const buttons = [
    ...card.querySelectorAll<HTMLElement>(
      'button:enabled, a[href], input:enabled, select:enabled, textarea:enabled, summary, [tabindex="0"]',
    ),
  ].filter((button) => button.tabIndex >= 0 && button.getClientRects().length)
  const first = buttons[0]
  const last = buttons.at(-1)
  const active = document.activeElement
  if (!first || active === card || active === (event.shiftKey ? first : last)) {
    event.preventDefault()
    const next = (event.shiftKey ? last : first) ?? card
    next.focus()
    // WebKit can still use the last click for the first Tab in the card.
    if (next.matches(':focus:not(:focus-visible, [data-tab-focus])')) {
      next.setAttribute('data-tab-focus', '')
      next.addEventListener(
        'blur',
        () => next.removeAttribute('data-tab-focus'),
        {
          once: true,
        },
      )
    }
  }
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
        if (e.key !== 'Escape' || e.defaultPrevented) return
        // Only the topmost overlay responds to Escape.
        if (openOverlayRoots[openOverlayRoots.length - 1] !== rootRef) return
        if (hasWindowAbove(rootRef.value)) return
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
        if (hasWindowAbove(root)) return
        onClose()
      }
      document.addEventListener('pointerdown', onPointerdown)
      cleanups.push(() =>
        document.removeEventListener('pointerdown', onPointerdown),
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
