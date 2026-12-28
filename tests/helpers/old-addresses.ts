import type { Page } from '@playwright/test'

/**
 * Gives the page the addresses of Chrome before version 130. That Chrome finds no host in
 * an address such as `tabiki-1://saved/14/7800/6133`, so the path starts with `//saved`.
 */
export async function oldAddresses(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const { get } = Object.getOwnPropertyDescriptor(URL.prototype, 'pathname')!
    Object.defineProperty(URL.prototype, 'pathname', {
      configurable: true,
      get(this: URL) {
        const path = get!.call(this) as string
        return this.protocol.startsWith('tabiki-')
          ? `//${this.host}${path}`
          : path
      },
    })
  })
}
