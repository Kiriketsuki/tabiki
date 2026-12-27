/**
 * Issue 95: the page is not empty while the database opens.
 */
import { test as base, type Page } from '@playwright/test'
import { test, expect } from './fixtures'

const OPENING = 'Opening your trips.'
const SLOW =
  'This takes longer than usual. Closing other Tabiki windows can help.'

base.use({ serviceWorkers: 'block' })

/** Holds the database file, so the real database stays closed. */
async function holdDatabase(page: Page): Promise<() => Promise<void>> {
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/*.wasm', async (route) => {
    await held
    await route.continue()
  })
  return () => {
    release()
    return Promise.resolve()
  }
}

/** Moves the CSS clock of the boot screen, so that no test waits 10 seconds. */
async function seek(page: Page, ms: number): Promise<void> {
  await page.evaluate((time) => {
    for (const animation of document.getAnimations()) {
      animation.pause()
      animation.currentTime = time
    }
  }, ms)
}

for (const motion of ['no-preference', 'reduce'] as const) {
  base(`shows each state in turn, motion: ${motion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion })
    const open = await holdDatabase(page)
    await page.goto('/', { waitUntil: 'domcontentloaded' })

    const boot = page.locator('.boot')
    const name = boot.getByText('Tabiki', { exact: true })
    const slow = boot.getByText(SLOW)
    await expect(boot).toBeAttached()

    await seek(page, 200)
    await expect(name).toBeHidden()

    await seek(page, 400)
    await expect(name).toBeVisible()
    await expect(boot.getByText(OPENING)).toBeVisible()
    await expect(slow).toBeHidden()
    await expect(page.getByRole('status')).toHaveText(OPENING)

    await seek(page, 10_100)
    await expect(slow).toBeVisible()
    await expect(page.getByRole('status')).toHaveText(SLOW, {
      timeout: 15_000,
    })

    await open()
    await expect(boot).toHaveCount(0)
  })
}

base('a failed database shows the message of today', async ({ page }) => {
  await page.route('**/*.wasm', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByText('Your trips did not open')).toBeVisible()
  await expect(page.locator('.boot')).toHaveCount(0)
})

test('a fast start never announces the boot screen', async ({ emptyPage }) => {
  await emptyPage.addInitScript(() => {
    new MutationObserver(() => {
      const text = document.querySelector('[data-boot-status]')?.textContent
      if (text) sessionStorage.setItem('boot-announced', text)
    }).observe(document, { subtree: true, childList: true })
  })
  await emptyPage.goto('/')
  await expect(emptyPage.locator('.boot')).toHaveCount(0)
  await emptyPage.waitForTimeout(500)
  expect(
    await emptyPage.evaluate(() => sessionStorage.getItem('boot-announced')),
  ).toBeNull()
})
