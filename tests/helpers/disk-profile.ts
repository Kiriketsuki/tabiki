import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test as base, type BrowserContext } from '@playwright/test'

type OpenPhone = () => Promise<BrowserContext>

/**
 * `openPhone` starts a browser that keeps its data on disk, as a phone does. The next
 * call quits it in the normal way and starts it again with the same data. The normal
 * profile of Playwright is in memory. WebKit empties the offline copy there when no
 * window and no worker uses it.
 */
export const test = base.extend<{ openPhone: OpenPhone }>({
  openPhone: async (
    { playwright, browserName, headless, launchOptions, viewport, hasTouch },
    use,
  ) => {
    // Chromium cannot save the offline copy in a folder with a long name on Windows.
    const profile = await mkdtemp(join(tmpdir(), 'tabiki-'))
    let phone: BrowserContext | undefined
    await use(async () => {
      await phone?.close()
      phone = await playwright[browserName].launchPersistentContext(profile, {
        ...launchOptions,
        headless,
        viewport,
        hasTouch,
      })
      return phone
    })
    await phone?.close()
    await rm(profile, { recursive: true, force: true, maxRetries: 5 })
  },
})
