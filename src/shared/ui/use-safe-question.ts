import { inject, nextTick, shallowRef, type ShallowRef } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, routerKey } from 'vue-router'
import { useStepInHistory } from '@/shared/step-in-history'

interface AskedQuestion<T> {
  /** What the open question is about. */
  readonly asked: Readonly<ShallowRef<T | undefined>>
  readonly ask: (about: T) => void
  /** The safe answer. The control that asked gets the focus back. */
  readonly keep: () => Promise<void>
  /** Closes the question, because the person answered it or left its part. */
  readonly close: () => void
}

/**
 * Holds one open question of a page. A step back closes only the question, as the
 * back button of a phone closes the top window. A tap on a link still leaves.
 */
export function useSafeQuestion<T>(
  controlOf: (about: T) => HTMLElement | null | undefined,
  onKeep: (about: T) => void = () => {},
): AskedQuestion<T> {
  const asked = shallowRef<T>()
  const close = (): void => {
    asked.value = undefined
  }

  async function keep(): Promise<void> {
    const about = asked.value
    close()
    await nextTick()
    if (about === undefined) return
    onKeep(about)
    controlOf(about)?.focus()
  }

  // A part can stand outside of a page, for example in a test.
  if (inject(routerKey, null)) {
    const stepOf = useStepInHistory()
    const guard = (): boolean => {
      if (asked.value === undefined || stepOf() === 0) return true
      void keep()
      return false
    }
    onBeforeRouteLeave(guard)
    onBeforeRouteUpdate(guard)
  }

  return { asked, ask: (about) => (asked.value = about), keep, close }
}
