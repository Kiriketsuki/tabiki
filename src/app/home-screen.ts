import { phoneKind } from '@/domains/today/maps-link'

interface Browser {
  readonly userAgent: string
  readonly maxTouchPoints: number
}

interface HomeScreenHelp {
  /** What the person must do before the first step. */
  readonly before?: string
  readonly steps: readonly string[]
}

const OTHER_BROWSERS_ON_IPHONE = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/

/**
 * The way to the home screen in a browser that gives an app no install button.
 * The words are those of the real menus. Chrome shows its own button instead.
 */
export function homeScreenHelp({
  userAgent,
  maxTouchPoints,
}: Browser): HomeScreenHelp | null {
  const phone = phoneKind(userAgent, maxTouchPoints)
  if (phone === 'android' && /Firefox\//.test(userAgent)) {
    return {
      steps: [
        'Open the menu of Firefox and tap "More".',
        'Tap "Add app to Home screen", and confirm the next window.',
        'Look for the Tabiki icon. It can be on another page of the home screen.',
      ],
    }
  }
  if (phone === 'iphone' && !OTHER_BROWSERS_ON_IPHONE.test(userAgent)) {
    return {
      // The app on the home screen has its own store on an iPhone.
      before:
        'The app on the home screen starts empty. Save a backup first, and restore it there.',
      // Safari 26 puts "Share" behind the three dots. Older versions show it.
      steps: [
        'Tap "Share" in Safari. If you do not see it, tap the three dots (•••) first.',
        'Tap "Add to Home Screen".',
      ],
    }
  }
  return null
}

/** True when the person opened Tabiki from the home screen. */
export function isOnHomeScreen(): boolean {
  const { standalone } = navigator as { standalone?: boolean }
  return (
    standalone === true ||
    (globalThis.matchMedia?.('(display-mode: standalone)')?.matches ?? false)
  )
}
