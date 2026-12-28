import { inject } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, routerKey } from 'vue-router'
import { useStepInHistory } from './step-in-history'

/**
 * A step back closes only the open part, as the back button of a phone closes the
 * top window. A tap on a link still leaves the page.
 */
export function useCloseOnStepBack(
  isOpen: () => boolean,
  close: () => void,
): void {
  // A part can stand outside of a page, for example in a test.
  if (!inject(routerKey, null)) return
  const stepOf = useStepInHistory()
  const guard = (): boolean => {
    if (!isOpen() || stepOf() === 0) return true
    close()
    return false
  }
  onBeforeRouteLeave(guard)
  onBeforeRouteUpdate(guard)
}
