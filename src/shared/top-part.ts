/**
 * The parts that lie over a page. Each one closes with Escape, as with its own button, so
 * a form asks before it drops words. A new window has the role "dialog" and needs nothing
 * more. Any other part takes the attribute.
 */
const OPEN_PARTS = [
  '[role="dialog"]',
  'dialog[open]',
  '.radial-fab__button[aria-expanded="true"]',
  '.date-field__icon-button[aria-expanded="true"]',
  '[data-closes-on-back]',
].join()

/** The search can stay open behind the list of bookings, and nobody sees it there. */
export const openParts = (): readonly Element[] =>
  [...document.querySelectorAll(OPEN_PARTS)].filter(
    (part) => getComputedStyle(part).visibility !== 'hidden',
  )

/** A warning or a form above the map owns Escape and taps on its backdrop. */
export function hasWindowAbove(root: HTMLElement | null): boolean {
  return openParts().some(
    (part) =>
      (part instanceof HTMLDialogElement ||
        part.getAttribute('aria-modal') === 'true') &&
      !part.contains(root),
  )
}

function closeWithEscape(): void {
  const target = document.activeElement ?? document.body
  target.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    }),
  )
}

/** The browser closes its own window only after a real key, so this asks for it. */
function closeDialog(dialog: HTMLDialogElement): void {
  const event = new Event('cancel', { cancelable: true })
  if (dialog.dispatchEvent(event)) dialog.close()
}

/** Closes the top part, or gives false when no part is open. A busy window stays. */
export function closeTopPart(): boolean {
  const parts = openParts()
  if (parts.length === 0) return false
  // The browser draws its own windows above everything else.
  const dialog = parts
    .filter((part) => part instanceof HTMLDialogElement)
    .at(-1)
  if (dialog) closeDialog(dialog)
  else closeWithEscape()
  return true
}
