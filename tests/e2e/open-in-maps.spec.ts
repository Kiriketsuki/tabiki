/** Issues 381 and 352: the way on foot to a near stop, and a phone without a map app. */
import { devices, expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { isMobile } from '@test/helpers/is-mobile'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

const LISBON = 'Europe/Lisbon'
const NEAR = '41.1456,-8.6103'
const PHONES = {
  iphone: {
    userAgent: devices['iPhone 14'].userAgent,
    near: `https://maps.apple.com/?daddr=${NEAR}&dirflg=w`,
  },
  android: {
    userAgent: devices['Pixel 7'].userAgent,
    near: `https://www.google.com/maps/dir/?api=1&destination=${NEAR}&travelmode=walking`,
  },
}

test.use({
  timezoneId: LISBON,
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

const maps = (page: Page) => page.getByRole('link', { name: 'Open in Maps' })
const problem = (page: Page) =>
  page.getByText('If no map app opens, use one of these.')

/** No browser on a computer has a map app, so each tap on a link opens nothing. */
async function open(page: Page, time: string): Promise<void> {
  await page.addInitScript(() => {
    document.addEventListener('click', (event) => {
      const link = (event.target as Element).closest('a')
      if (/^(geo:|https:)/.test(link?.getAttribute('href') ?? ''))
        event.preventDefault()
    })
  })
  await page.route(/^https:/, (route) => route.abort())
  await installSeededDb(page, seedOf(sampleTrip()))
  await page.clock.install({ time: instantAt('2027-05-14', time, LISBON) })
  await page.goto('/trips/portugal-sample/today')
  await expect(page.locator('.today__day')).toBeVisible()
}

for (const [phone, { userAgent, near }] of Object.entries(PHONES)) {
  test.describe(`on ${phone}`, () => {
    test.use({ userAgent, viewport: { width: 390, height: 664 } })

    test('a near stop opens the way on foot, and a far one the pin', async ({
      page,
    }) => {
      // The station is some steps from the hotel before it.
      await open(page, '14:05')
      await expect(maps(page)).toHaveAttribute('href', near)
      // The hotel in Porto comes after a train from Lisbon.
      await open(page, '13:05')
      await expect(maps(page)).toHaveAttribute(
        'href',
        /41\.1462,-8\.6119.*Sample/,
      )
    })
  })
}

for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 664 },
  { width: 565, height: 1030 },
]) {
  test.describe(`without a map app at ${viewport.width}`, () => {
    test.use({ viewport, userAgent: PHONES.android.userAgent })

    test('a tap that opens nothing says what to do', async ({
      page,
      browserName,
      context,
    }) => {
      if (browserName === 'chromium')
        await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await open(page, '13:05')
      await maps(page).tap()
      await expect(problem(page)).toHaveCount(0)
      await page.clock.runFor(2_100)
      await expect(problem(page)).toBeVisible()

      const web = page.getByRole('link', {
        name: 'Open the map in the browser',
      })
      await expect(web).toHaveAttribute(
        'href',
        'https://www.google.com/maps/search/?api=1&query=41.1462,-8.6119',
      )
      const copy = page.getByRole('button', { name: 'Copy the address' })
      for (const control of [web, copy]) {
        const box = await control.boundingBox()
        expect(box?.height).toBeGreaterThanOrEqual(44)
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(
          viewport.width,
        )
      }
      await web.scrollIntoViewIfNeeded()
      await page.screenshot({
        path: `pictures/maps-${browserName}-${viewport.width}-today.png`,
      })
      if (browserName === 'chromium') {
        await copy.tap()
        await expect(page.getByText('You copied the address.')).toBeVisible()
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
          'Rua do Exemplo 12, Porto',
        )
      }
    })

    test('the page of a stop in the plan says it too', async ({
      page,
      browserName,
    }) => {
      await open(page, '13:05')
      await page.goto('/trips/portugal-sample')
      await page.locator('[data-item-id="checkin-porto"]').first().tap()
      const stop = page.getByRole('dialog', {
        name: 'Check in at Sample House Porto',
      })
      await maps(page).tap()
      await page.clock.runFor(2_100)
      await expect(
        stop.getByText('If no map app opens, use one of these.'),
      ).toBeVisible()
      await page.screenshot({
        path: `pictures/maps-${browserName}-${viewport.width}-stop.png`,
      })
    })
  })
}

test.describe('with a map app', () => {
  test.use({
    viewport: { width: 390, height: 664 },
    userAgent: PHONES.android.userAgent,
  })

  test('the page says nothing when the app takes the focus', async ({
    page,
  }) => {
    await open(page, '13:05')
    await maps(page).tap()
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await page.clock.runFor(3_000)
    await expect(problem(page)).toHaveCount(0)
    // An app that comes after the message takes the message away.
    await maps(page).tap()
    await page.clock.runFor(2_100)
    await expect(problem(page)).toBeVisible()
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await expect(problem(page)).toHaveCount(0)
  })
})
