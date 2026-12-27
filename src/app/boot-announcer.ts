// A screen reader announces text that arrives in a live region. It can miss
// text that only CSS reveals, so this copies the boot screen into the region.
// The delays match src/styles/boot.css.
const SHOWN_AFTER_MS = 300
const SLOW_AFTER_MS = 10_000

export function announceBoot(): () => void {
  const status = document.querySelector('[data-boot-status]')

  const announce = (selector: string, delay: number) =>
    setTimeout(() => {
      const text = document.querySelector(selector)?.textContent?.trim()
      if (status && text) status.textContent = text
    }, delay)

  const timers = [
    announce('.boot__line', SHOWN_AFTER_MS),
    announce('.boot__slow', SLOW_AFTER_MS),
  ]

  return () => timers.forEach(clearTimeout)
}
