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
