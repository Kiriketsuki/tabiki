import { App } from '@capacitor/app'
import type { Router } from 'vue-router'
import { closeTopPart } from '@/shared/top-part'

/**
 * Does what a person expects of the back button: it closes the top window, then it
 * goes one page back. From the list of trips, it leaves the app. A window closes in the
 * same way as with its own button, so it keeps a draft or asks about it.
 */
export function goBack(router: Router): 'closed' | 'page' | 'leave' {
  if (closeTopPart()) return 'closed'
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
