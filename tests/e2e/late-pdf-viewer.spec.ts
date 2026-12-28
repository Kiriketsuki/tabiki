import { resolve } from 'node:path'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { stubNetwork, zipSample } from '@test/helpers/real-database'
import { keptViewer, viewerIsKept } from '@test/helpers/restore-ticket'
import { filesOf, SiteServer } from '@test/helpers/site-server'

const BOOKING = '/trips/portugal-sample/bookings/sample-flight-out'
const NEEDS_SIGNAL = 'Tabiki can show this PDF as soon as you have a signal.'

test.use({ hasTouch: true, viewport: { width: 390, height: 664 } })
test.describe.configure({ timeout: 90_000 })

let server: SiteServer
test.beforeAll(async () => {
  server = new SiteServer(filesOf(resolve('dist')))
  await server.open()
})
test.afterAll(() => server.close())
test.beforeEach(() => (server.isCut = false))

async function setSignal(context: BrowserContext, isThere: boolean) {
  server.isCut = !isThere
  await context.setOffline(!isThere)
  if (!isThere) return
  // After a reload without a signal, the Firefox of Playwright never tells a page that
  // the signal is back. A second event changes nothing in the other browsers.
  await context
    .pages()[0]
    .evaluate(() => window.dispatchEvent(new Event('online')))
}

const addFile = (page: Page, name: string) =>
  page.locator('input[accept*=".pdf"]').setInputFiles(`tests/fixtures/${name}`)

async function openBooking(page: Page): Promise<void> {
  await stubNetwork(page)
  await page.goto(`${server.origin}/import`)
  await page.locator('input[type=file]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: zipSample((_name, text) => text),
  })
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.waitForURL(/\/trips\/portugal/)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await page.goto(server.origin + BOOKING)
  // While a test answers requests, Firefox goes around the offline worker. This page
  // has no map, so it asks no other server.
  await page.unrouteAll()
  await expect(page.locator('input[accept*=".pdf"]')).toBeAttached()
}

async function expectTicket(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('1 of 2')).toBeVisible({ timeout: 20_000 })
  await expect(dialog.getByRole('alert')).toHaveCount(0)
}

test('the first PDF brings the viewer, and then it opens in flight mode', async ({
  page,
  context,
}) => {
  await openBooking(page)
  expect(await keptViewer(page)).toEqual([])

  await addFile(page, 'ticket.pdf')
  await expect(page.getByText('Ready for offline use.')).toBeVisible()
  await viewerIsKept(page)
  await setSignal(context, false)
  await page.reload()
  await page.getByRole('button', { name: 'Open ticket.pdf' }).tap()
  await expectTicket(page)
})

test('the first PDF without a signal waits, and gets the viewer with the signal', async ({
  page,
  context,
}) => {
  await openBooking(page)
  await setSignal(context, false)
  await addFile(page, 'ticket.pdf')
  await expect(page.getByText(NEEDS_SIGNAL)).toBeVisible()
  await page.getByRole('button', { name: 'Open ticket.pdf' }).tap()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('alert')).toHaveText(
    `${NEEDS_SIGNAL} You can download it now.`,
  )

  // Nobody taps anything now.
  await setSignal(context, true)
  await expectTicket(page)
  await viewerIsKept(page)
  await dialog.getByRole('button', { name: 'Close' }).tap()
  await expect(page.getByText('Ready for offline use.')).toBeVisible()
  await expect(page.getByText(NEEDS_SIGNAL)).toHaveCount(0)

  await setSignal(context, false)
  await page.reload()
  await page.getByRole('button', { name: 'Open ticket.pdf' }).tap()
  await expectTicket(page)
})

test('a page that opens without a signal says it for an older PDF too', async ({
  page,
  context,
}) => {
  await openBooking(page)
  await setSignal(context, false)
  await addFile(page, 'ticket.pdf')
  await expect(page.getByText(NEEDS_SIGNAL)).toBeVisible()
  await page.reload()
  await expect(page.getByText(NEEDS_SIGNAL)).toBeVisible()

  await setSignal(context, true)
  await expect(page.getByText('Ready for offline use.')).toBeVisible({
    timeout: 20_000,
  })
})
