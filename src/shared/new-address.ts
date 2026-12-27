import { isPhoneApp } from './phone-app'

/**
 * The address that Tabiki moves to. The build writes it into the page, so that boot.js
 * can read it too. Without a move, the page does not have it.
 */
export function newAddress(): string | null {
  const tag = document.querySelector<HTMLMetaElement>(
    'meta[name="tabiki-new-address"]',
  )
  return tag?.content || null
}

/**
 * Tells on which side of the move this page is. The phone app keeps its own trips, and
 * its page is always at https://localhost, so nobody moves there.
 */
export function moveSide(): 'old' | 'new' | null {
  const address = newAddress()
  if (!address || isPhoneApp()) return null
  return window.location.origin === address ? 'new' : 'old'
}

/** The name that a person reads and types, such as "tabiki.app". */
export const nameOf = (address: string): string => new URL(address).host
