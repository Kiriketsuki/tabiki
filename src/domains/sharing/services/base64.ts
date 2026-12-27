import { strFromU8 } from 'fflate'

export const toBase64 = (bytes: Uint8Array): string =>
  btoa(strFromU8(bytes, true))

export const fromBase64 = (value: string): Uint8Array =>
  Uint8Array.from(atob(value), (char) => char.charCodeAt(0))
