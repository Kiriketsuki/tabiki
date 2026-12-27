/** Nobody can own this address, so a key never leads to a real site. */
const NO_SITE = 'https://tabiki.invalid'

/**
 * The key of a file in the cache of the browser. The cache accepts only web
 * addresses, but the pages of the iPhone app start with `capacitor://`.
 */
export function cacheKey(path: string): string {
  const isWeb = /^https?:$/.test(location.protocol)
  return new URL(path, isWeb ? location.origin : NO_SITE).href
}
