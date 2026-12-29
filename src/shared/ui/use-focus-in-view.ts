import { watch, type WatchSource } from 'vue'

/** The keyboard can reach a long answer as the text grows or the phone turns. */
export function useFocusInView(root: WatchSource<HTMLElement | null>): void {
  watch(root, (panel, _previous, onClose) => {
    if (!panel || typeof ResizeObserver === 'undefined') return
    const reveal = () => {
      const field = document.activeElement
      // A tap on Back can restore focus without the keyboard focus line.
      if (
        field === panel ||
        !field?.matches(':focus-visible, [data-follow-focus]') ||
        !panel.contains(field)
      )
        return
      const box = field.getBoundingClientRect()
      const x = box.left + box.width / 2
      const inView = (y: number) =>
        field.contains(document.elementFromPoint(x, y))
      if (inView(box.top + 1) && inView(box.bottom - 1)) return
      field.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: 'instant',
      })
    }

    // Let the browser scroll first. Firefox can stop at the first line of a name.
    let frame = 0
    const afterFocus = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(reveal)
    }
    panel.addEventListener('focusin', afterFocus)
    const resize = new ResizeObserver(reveal)
    resize.observe(panel)
    const page = panel.closest('main')
    if (page) resize.observe(page)
    // Even when the panel fills its space, the words inside it can grow.
    for (const part of panel.children) resize.observe(part)
    onClose(() => {
      panel.removeEventListener('focusin', afterFocus)
      cancelAnimationFrame(frame)
      resize.disconnect()
    })
  })
}
