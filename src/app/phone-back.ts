import { App } from '@capacitor/app'
import type { Router } from 'vue-router'
import { usePinDropStore } from '@/domains/map/stores/use-pin-drop-store'

/** Each of these lies over the page, and Escape closes the top one. */
const OPEN_PARTS = [
  '[role="dialog"]',
  '.radial-fab__button[aria-expanded="true"]',
  '.date-field__icon-button[aria-expanded="true"]',
].join()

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

/**
 * Does what a person expects of the back button: it closes the top window, then it
 * goes one page back. From the list of trips, it leaves the app. A window closes in the
 * same way as with its own button, so it keeps a draft or asks about it.
 */
export function goBack(router: Router): 'closed' | 'page' | 'leave' {
  const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]')
  const dialog = [...dialogs].at(-1)
  if (dialog) {
    closeDialog(dialog)
    return 'closed'
  }
  if (document.querySelector(OPEN_PARTS) || usePinDropStore().active) {
    closeWithEscape()
    return 'closed'
  }
  if (router.currentRoute.value.name === 'trips') return 'leave'
  // The app can open on Today or on a trip, with no page before it.
  if (router.options.history.state['back']) router.back()
  else void router.replace('/')
  return 'page'
}

/** Only Android has this button. An iPhone never sends the event. */
export async function watchBackButton(router: Router): Promise<void> {
  await App.addListener('backButton', () => {
    if (goBack(router) === 'leave') void App.minimizeApp()
  })
}
