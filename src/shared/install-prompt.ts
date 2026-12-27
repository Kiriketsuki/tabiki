import { shallowRef } from 'vue'

export interface InstallEvent extends Event {
  prompt(): Promise<void>
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed'
    platform: string
  }>
}

/**
 * The browser sends this event once, soon after the start. The page of a shared link
 * shows no prompt, so the app keeps the event for the first page that does.
 */
export const installEvent = shallowRef<InstallEvent | null>(null)

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  installEvent.value = event as InstallEvent
})

/** True when the person opened the app from the home screen. */
export function isOnHomeScreen(): boolean {
  const { standalone } = navigator as Navigator & { standalone?: boolean }
  return (
    standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  )
}

/** An iPad calls itself a Mac, but a Mac has no touch screen. */
export function isIosBrowser(): boolean {
  const { userAgent, maxTouchPoints } = navigator
  return (
    /iPhone|iPad|iPod/.test(userAgent) ||
    (userAgent.includes('Macintosh') && maxTouchPoints > 1)
  )
}
