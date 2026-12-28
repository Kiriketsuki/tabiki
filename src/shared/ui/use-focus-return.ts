import { onUnmounted } from 'vue'

const OPEN_WINDOW = '[role="dialog"], dialog[open]'

/** The last control on the page that opened a window. */
let lastOpener: HTMLElement | null = null

/**
 * Remembers the control that opens a window. The answer gives it the focus back,
 * after the window is gone. Headless UI drops the focus when Escape closes one.
 *
 * One window can lead to the next one and go away. Then the control on the page
 * gets the focus.
 */
export function rememberOpener(): () => void {
  const active = document.activeElement as HTMLElement | null
  const opener = active === document.body ? null : active
  if (opener && !opener.closest(OPEN_WINDOW)) lastOpener = opener
  const onPage = lastOpener

  return () => {
    setTimeout(() => {
      const target = opener?.isConnected ? opener : onPage
      const windows = [...document.querySelectorAll(OPEN_WINDOW)]
      if (windows.length === 0) lastOpener = null
      const isCovered = windows.some((open) => !open.contains(target))
      if (target?.isConnected && !isCovered) target.focus()
    })
  }
}

/** For a part that mounts and goes away together with its window. */
export function useFocusReturn(): void {
  onUnmounted(rememberOpener())
}
