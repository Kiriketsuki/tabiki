import { phoneOfAppWindow } from '@/app/app-window'
import { phoneKind } from '@/domains/today/maps-link'
import { isPhoneApp } from '@/shared/phone-app'

interface Browser {
  readonly userAgent: string
  readonly maxTouchPoints: number
}

const OTHER_BROWSERS_ON_IPHONE = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/

/** Safari on an iPhone or an iPad, and not a window that only calls itself Safari. */
export const isSafariOnPhone = ({
  userAgent,
  maxTouchPoints,
}: Browser): boolean =>
  phoneKind(userAgent, maxTouchPoints) === 'iphone' &&
  /Safari\//.test(userAgent) &&
  !OTHER_BROWSERS_ON_IPHONE.test(userAgent) &&
  !phoneOfAppWindow({ userAgent, maxTouchPoints })

/**
 * The way to the home screen in a browser that gives an app no install button.
 * The words are those of the real menus. Chrome shows its own button instead.
 */
export function homeScreenSteps({
  userAgent,
  maxTouchPoints,
}: Browser): readonly string[] {
  const phone = phoneKind(userAgent, maxTouchPoints)
  if (phone === 'android' && /Firefox\//.test(userAgent)) {
    return [
      'Open the menu of Firefox and tap "More".',
      'Tap "Add app to Home screen", and confirm the next window.',
      'Look for the Tabiki icon. It can be on another page of the home screen.',
      'Your phone can ask about notifications from Firefox. Tabiki sends none.',
    ]
  }
  if (isSafariOnPhone({ userAgent, maxTouchPoints })) {
    // Safari 26 hides both behind another button. A person can change its bar.
    return [
      'Tap "Share" in Safari. If you do not see it, tap the three dots first.',
      'Tap "Add to Home Screen". If you do not see it, tap "View More" first.',
      'Look for the Tabiki icon. It can be on another page of the home screen.',
      'The new app starts without your trips. Save a backup here and restore it there.',
    ]
  }
  return []
}

/** True when the person opened Tabiki from the home screen, as each phone app does. */
export function isOnHomeScreen(): boolean {
  const { standalone } = navigator as { standalone?: boolean }
  return (
    isPhoneApp() ||
    standalone === true ||
    (globalThis.matchMedia?.('(display-mode: standalone)')?.matches ?? false)
  )
}
