import { inject } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, routerKey } from 'vue-router'
import { useStepInHistory } from './step-in-history'
import { openParts } from './top-part'

/**
 * A step back closes only a part that stands in the page, such as a question. A tap on a
 * link still leaves. What lies over the page closes first, and `step-back.ts` does that.
 */
export function useCloseOnStepBack(
  isOpen: () => boolean,
  close: () => void,
): void {
  // A part can stand outside of a page, for example in a test.
  if (!inject(routerKey, null)) return
  const stepOf = useStepInHistory()
  const guard = (): boolean => {
    if (!isOpen() || stepOf() === 0 || openParts().length > 0) return true
    close()
    return false
  }
  onBeforeRouteLeave(guard)
  onBeforeRouteUpdate(guard)
}
