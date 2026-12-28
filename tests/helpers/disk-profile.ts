import { test as base, type BrowserContext } from '@playwright/test'

/**
 * `phone` is a browser that keeps its data on disk, as a phone does. The normal
 * profile of Playwright is in memory. WebKit empties the offline copy there when no
 * window and no worker uses it.
 */
export const test = base.extend<{ phone: BrowserContext }>({
  phone: async (
    { playwright, browserName, headless, launchOptions, viewport, hasTouch },
    use,
    info,
  ) => {
    const context = await playwright[browserName].launchPersistentContext(
      info.outputPath('profile'),
      { ...launchOptions, headless, viewport, hasTouch },
    )
    await use(context)
    await context.close()
  },
})
