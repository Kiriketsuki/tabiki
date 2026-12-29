import { expect, test, type Page } from '@playwright/test'
import { isMobile } from '@test/helpers/is-mobile'

// A new version removes the page files of the old version from the server. These
// tests take the files away and tap like a person on a phone.

const IMPORT_FILE = /\/assets\/ImportView.*\.js/
const notice = 'This page did not open. Check your signal, then try again.'

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  isMobile,
})

/** Waits until the database is open, because its files also come from the server. */
async function openApp(page: Page): Promise<void> {
  await page.goto('/')
  // WebKit on Windows needs up to ten seconds for the real database.
  await expect(page.getByText('Your trips', { exact: true })).toBeVisible({
    timeout: 20_000,
  })
}

const importPage = (page: Page) => page.locator('.import-flow')

async function tapImport(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'New trip or import' }).tap()
  await page.getByRole('button', { name: 'Import a trip' }).tap()
}

/** Counts how often the browser loads a whole page from the server. */
function countLoads(page: Page): { readonly paths: string[] } {
  const paths: string[] = []
  page.on('request', (request) => {
    if (request.isNavigationRequest()) {
      paths.push(new URL(request.url()).pathname)
    }
  })
  return { paths }
}

test.describe('without the offline copy', () => {
  test.use({ serviceWorkers: 'block' })

  test('an open app keeps its pages when the server loses the files', async ({
    page,
  }) => {
    const early = ['ImportView', 'SettingsView', 'TripDetailView'].map((name) =>
      page.waitForResponse((r) => r.url().includes(`/assets/${name}`)),
    )
    await openApp(page)
    await Promise.all(early)
    const loads = countLoads(page)
    await page.route('**/assets/**', (route) => route.fulfill({ status: 404 }))

    await tapImport(page)
    await expect(importPage(page)).toBeVisible()
    await page.getByRole('link', { name: 'Settings' }).tap()
    await expect(page.getByRole('button', { name: 'Dark' })).toBeVisible()
    expect(loads.paths).toEqual([])
  })

  test('a missing page loads again from the server', async ({ page }) => {
    let isGone = true
    await page.route(IMPORT_FILE, (route) =>
      isGone ? route.fulfill({ status: 404 }) : route.continue(),
    )
    await openApp(page)
    const loads = countLoads(page)
    // The new version answers the load of the whole page.
    page.on('request', (request) => {
      if (request.isNavigationRequest()) isGone = false
    })

    await tapImport(page)
    await expect(importPage(page)).toBeVisible()
    expect(loads.paths).toEqual(['/import'])
  })

  test('a page that stays away gives a message and one more try', async ({
    page,
  }) => {
    let isGone = true
    await page.route(IMPORT_FILE, (route) =>
      isGone ? route.fulfill({ status: 404 }) : route.continue(),
    )
    await openApp(page)
    const loads = countLoads(page)

    await tapImport(page)
    await expect(page.getByRole('alert')).toContainText(notice)
    // One load only, because a second one fails in the same way.
    expect(loads.paths).toEqual(['/import'])

    isGone = false
    await page.getByRole('button', { name: 'Try again' }).tap()
    await expect(importPage(page)).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('without a signal the app stays open and says why', async ({
    page,
    context,
  }) => {
    await page.route(IMPORT_FILE, (route) => route.abort())
    await openApp(page)
    const loads = countLoads(page)
    await context.setOffline(true)

    await tapImport(page)
    await expect(page.getByRole('alert')).toContainText(notice)
    await expect(page.getByText('Your trips', { exact: true })).toBeVisible()
    expect(loads.paths).toEqual([])
  })

  test('a slow page shows that it loads', async ({ page }) => {
    let answer = (): void => undefined
    const answered = new Promise<void>((resolve) => (answer = resolve))
    await page.route(IMPORT_FILE, async (route) => {
      await answered
      await route.continue()
    })
    await openApp(page)

    await tapImport(page)
    await expect(page.getByText('Loading…', { exact: true })).toBeVisible()
    answer()
    await expect(importPage(page)).toBeVisible()
    await expect(page.getByText('Loading…', { exact: true })).toHaveCount(0)
  })
})

test('the offline copy controls the first visit', async ({ page, context }) => {
  await openApp(page)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await context.setOffline(true)

  await page.getByRole('link', { name: 'Settings' }).tap()
  await expect(page.getByRole('button', { name: 'Dark' })).toBeVisible()
})

test('a page change does not wait for an animation frame', async ({ page }) => {
  await openApp(page)
  // A busy phone can draw no frame for seconds.
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0
  })

  await tapImport(page)
  await expect(importPage(page)).toBeVisible()
  await page.getByRole('link', { name: 'Settings' }).tap()
  await expect(page.getByRole('button', { name: 'Dark' })).toBeVisible()
  await page.getByRole('link', { name: 'Trips' }).tap()
  await expect(page.getByText('Your trips', { exact: true })).toBeVisible()
})
