/** The browser never sends the part after the # to a server. */
export const linkFor = (linkSecret: string): string =>
  `${window.location.origin}/s#${linkSecret}`
