import { newAddress } from '@/shared/new-address'

/**
 * The browser never sends the part after the # to a server. A link lives longer than
 * the old address of Tabiki, so it has the new one.
 */
export const linkFor = (linkSecret: string): string =>
  `${newAddress() ?? window.location.origin}/s#${linkSecret}`
