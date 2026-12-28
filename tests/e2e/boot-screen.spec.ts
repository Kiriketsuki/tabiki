/**
 * Issue 95: the page is not empty while the database opens.
 */
import { test as base, type Page } from '@playwright/test'
import { test, expect } from './fixtures'

const OPENING = 'Opening your trips.'
const SLOW =
  'This takes longer than usual. Closing other Tabiki windows can help.'

base.use({ serviceWorkers: 'block' })

function watchDatabaseRequests(page: Page) {
  const databases: string[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('.wasm')) databases.push(request.url())
  })
  return databases
}

base(
  'asks to check the signal when boot.js does not arrive',
  async ({ page }) => {
    const databases = watchDatabaseRequests(page)
    await page.route('**/boot.js', (route) => route.abort('timedout'))
    await page.goto('/')
    const advice = page.getByRole('main')
    await expect(advice.getByRole('heading')).toHaveText(
      'Tabiki did not start.',
    )
    await expect(
      advice.getByText('Check your signal, then load this page again.'),
    ).toBeVisible()
    await expect(advice.getByRole('list')).toHaveCount(0)
    await expect(advice.getByText('Your browser lacks a feature')).toBeHidden()
    await expect(page.locator('.boot')).toBeHidden()
    expect(databases).toEqual([])
  },
)

for (const feature of ['locks', 'indexedDB', 'WebAssembly', 'replaceAll']) {
  base(`gives advice when the browser lacks ${feature}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 })
    await page.addInitScript((name) => {
      const target =
        name === 'locks'
          ? navigator
          : name === 'replaceAll'
            ? String.prototype
            : window
      Object.defineProperty(target, name, { value: undefined })
    }, feature)
    // An old browser may not even parse the module that starts Vue.
    if (feature === 'replaceAll') {
      await page.route('**/assets/*.js', (route) => route.abort())
    }
    const databases = watchDatabaseRequests(page)
    await page.goto('/')
    const advice = page.getByRole('main')
    await expect(advice.getByRole('heading')).toHaveText(
      'This browser cannot open Tabiki',
    )
    const reason =
      feature === 'locks' || feature === 'indexedDB'
        ? 'Tabiki cannot save trips safely here.'
        : 'Your browser lacks a feature that Tabiki needs.'
    await expect(advice.getByText(reason)).toBeVisible()
    await expect(advice).toContainText('iOS 16.4')
    await expect(advice).toContainText('Android 7')
    await expect(advice).toContainText('Chrome 111')
    await expect(advice).toContainText('Firefox 128')
    await expect(page.locator('.boot')).toBeHidden()
    await expect(page.getByRole('status')).toHaveCount(0)
    expect(databases).toEqual([])
  })
}

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 16_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.3 Mobile/15E148 Safari/604.1'
const NEEDS_IOS =
  'Tabiki needs iOS 16.4 or later. Update iOS in Settings, under General and Software Update.'

/** Safari before version 16.4 refuses this pattern, also in a file that it loads. */
function refuseLookbehind(): void {
  const Real = RegExp
  window.RegExp = new Proxy(Real, {
    construct(target, [pattern, ...rest]: [string | RegExp, ...string[]]) {
      if (String(pattern).includes('(?<!')) throw new SyntaxError('old Safari')
      return new target(pattern, ...rest)
    },
  })
}

for (const [device, userAgent, sentence] of [
  ['an iPhone', IPHONE, NEEDS_IOS],
  ['a computer', undefined, 'Your browser lacks a feature that Tabiki needs.'],
] as const) {
  base(
    `Safari before 16.4 on ${device} gets one reason`,
    async ({ browser }) => {
      const context = await browser.newContext({
        userAgent,
        serviceWorkers: 'block',
        viewport: { width: 390, height: 664 },
      })
      const page = await context.newPage()
      await page.addInitScript(refuseLookbehind)
      const databases = watchDatabaseRequests(page)
      await page.goto('/')
      const advice = page.getByRole('main')
      await expect(advice.getByRole('heading')).toHaveText(
        'This browser cannot open Tabiki',
      )
      await expect(advice.getByText(sentence)).toBeVisible()
      // One sentence is enough on an iPhone. The rest names other phones.
      await expect(advice.getByRole('list')).toHaveCount(
        userAgent === IPHONE ? 0 : 1,
      )
      await expect(advice.locator('p:visible')).toHaveCount(
        userAgent === IPHONE ? 1 : 2,
      )
      expect(databases).toEqual([])
      await context.close()
    },
  )
}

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

base('shows in the dark theme before the app script runs', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.route('**/assets/*.js', (route) => route.abort())
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('.boot__name')).toBeVisible()
  await expect(page.locator('.browser-help')).toBeHidden()
})

test('a fast start removes the boot screen', async ({ emptyPage }) => {
  await emptyPage.goto('/')
  await expect(emptyPage.locator('.boot')).toHaveCount(0)
})
