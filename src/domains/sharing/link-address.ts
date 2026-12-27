import { webAddress } from '@/shared/phone-app'

/** The browser never sends the part after the # to a server. */
export const linkFor = (linkSecret: string): string =>
  `${webAddress()}/s#${linkSecret}`
