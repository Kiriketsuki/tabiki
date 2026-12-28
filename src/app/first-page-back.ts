import type { Router } from 'vue-router'
import { closeTopPart, openParts } from '@/shared/top-part'

interface Watcher {
  onclose: (() => void) | null
  destroy(): void
}
type WatcherClass = new () => Watcher

/** What can open or close a part of the page. */
const CHANGES: MutationObserverInit = {
  subtree: true,
  childList: true,
  attributeFilter: ['open', 'aria-expanded', 'data-closes-on-back'],
}

/**
 * The first page after the start has no page before it. A step back then leaves Tabiki,
 * and the router never sees it. Chrome on Android asks a CloseWatcher first, so one waits
 * while a part is open there. Other browsers do nothing on such a page, or have no such
 * class. A keyboard would close two parts with one Escape, so a computer has none.
 */
export function closeBeforeLeavingTabiki(router: Router): void {
  const CloseWatcher = (window as { CloseWatcher?: WatcherClass }).CloseWatcher
  if (!CloseWatcher || !/Android/.test(navigator.userAgent)) return
  let watcher: Watcher | undefined

  function update(): void {
    const isNeeded =
      !router.options.history.state['back'] && openParts().length > 0
    if (isNeeded && !watcher) {
      watcher = new CloseWatcher!()
      watcher.onclose = () => {
        watcher = undefined
        closeTopPart()
        // A window that is busy stays without any change of the page.
        setTimeout(update)
      }
    } else if (!isNeeded) {
      watcher?.destroy()
      watcher = undefined
    }
  }
  new MutationObserver(update).observe(document.body, CHANGES)
}
