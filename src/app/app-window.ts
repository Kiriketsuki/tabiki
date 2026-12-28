import { phoneKind, type PhoneKind } from '@/domains/today/maps-link'
import { isPhoneApp } from '@/shared/phone-app'

/** Telegram puts this object into each page of its window. #447 names the source. */
const hasTelegramMark = (): boolean => 'TelegramWebviewProxy' in globalThis

/**
 * A plain window on an iPhone does not name Safari and has no service worker. Other
 * browsers have a worker, and so has an app on the home screen. #447 has the test.
 */
const isPlainIPhoneWindow = (userAgent: string): boolean =>
  !/Safari\//.test(userAgent) &&
  globalThis.isSecureContext &&
  !(navigator as { serviceWorker?: unknown }).serviceWorker

/**
 * The phone, when the page runs in a window inside another app. Such a window keeps
 * its own data. The window of Telegram calls itself Safari or Chrome, so its name is
 * not enough. The Android app of Tabiki is such a window too, and it needs no way out.
 */
export function phoneOfAppWindow({
  userAgent,
  maxTouchPoints,
}: {
  readonly userAgent: string
  readonly maxTouchPoints: number
}): Exclude<PhoneKind, 'other'> | null {
  const phone = phoneKind(userAgent, maxTouchPoints)
  if (phone === 'other' || isPhoneApp()) return null
  if (hasTelegramMark()) return phone
  const isPlainWindow =
    phone === 'iphone'
      ? isPlainIPhoneWindow(userAgent)
      : /; wv\)/.test(userAgent)
  return isPlainWindow ? phone : null
}

/**
 * The address that opens a link in the browser of the phone. Only Telegram gets it,
 * because its code passes both forms on. Another app can show an error page instead.
 * Android cuts at the last #, so the secret before it stays whole.
 */
export function browserAddress(
  link: string,
  phone: Exclude<PhoneKind, 'other'>,
): string | null {
  if (!hasTelegramMark()) return null
  if (phone === 'iphone') return `x-safari-${link}`
  const [scheme] = link.split(':', 1)
  return `intent${link.slice(scheme.length)}#Intent;scheme=${scheme};end`
}
