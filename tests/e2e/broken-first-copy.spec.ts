import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { stubNetwork, zipSample } from '@test/helpers/real-database'
import { filesOf, SiteServer } from '@test/helpers/site-server'

/** The page itself never asks for this file, so only the installation breaks off. */
const FILE = '/icons/icon-512x512.png'
const PLANET = 'https://tiles.openfreemap.org/planet'

test.use({ viewport: { width: 390, height: 664 }, hasTouch: true })
test.describe.configure({ timeout: 120_000 })

let server: SiteServer
test.beforeAll(async () => {
  server = new SiteServer(filesOf(resolve('dist')))
  await server.open()
})
test.afterAll(() => server.close())
test.beforeEach(() => {
  server.asked.length = 0
  server.isMissing = (path) => path === FILE
})

/** Imports the trip and saves its map, while the installation of the app fails. */
async function saveMap(page: Page) {
  await stubNetwork(page)
  await page.route(`${PLANET}**`, (route) => {
    const headers = { 'Access-Control-Allow-Origin': '*' }
    const { url, method } = {
      url: route.request().url(),
      method: route.request().method(),
    }
    if (url === PLANET)
      return route.fulfill({
        headers,
        json: { tiles: [`${PLANET}/20261220_080001_pt/{z}/{x}/{y}.pbf`] },
      })
    if (method === 'HEAD')
      return route.fulfill({ headers: { ...headers, 'Content-Length': '2' } })
    return route.fulfill({ headers, body: Buffer.from([26, 0]) })
  })
  await page.clock.setFixedTime(new Date('2027-04-27T12:00:00Z'))
  await page.goto(`${server.origin}/import`)
  await page.locator('input[type=file]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: zipSample((_name, text) => text),
  })
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.waitForURL(/\/trips\/portugal/)
  // A reload would lose this mark.
  await page.evaluate(() => (document.body.dataset.visit = 'first'))
  await page
    .getByRole('button', { name: 'Save the map for use without a signal' })
    .click()
  const panel = page.getByRole('dialog', { name: 'Map without a signal' })
  await panel.getByRole('button', { name: 'Save map', exact: true }).click()
  await expect(panel).toContainText('Map saved', { timeout: 60_000 })
  await expect(panel).toContainText('Tabiki saves itself on this device.')
  await expect.poll(() => server.asked.includes(FILE)).toBe(true)
  // The browser forgets the installation that broke off.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const found = await navigator.serviceWorker.getRegistration()
        return found?.installing ?? found?.waiting ?? found?.active ?? null
      }),
    )
    .toBeNull()
  return panel
}

async function expectReady(page: Page): Promise<void> {
  const panel = page.getByRole('dialog', { name: 'Map without a signal' })
  await expect(panel).toContainText('Ready for flight mode', {
    timeout: 30_000,
  })
  await expect(page.locator('body')).toHaveAttribute('data-visit', 'first')
}

test('the first installation starts again when the signal returns', async ({
  page,
  context,
}) => {
  await saveMap(page)
  await context.setOffline(true)
  server.isMissing = () => false
  await context.setOffline(false)
  await expectReady(page)
})

test('the first installation starts again with the window of the saved map', async ({
  page,
}) => {
  const panel = await saveMap(page)
  await panel.getByRole('button', { name: 'Close' }).click()
  server.isMissing = () => false
  await page.getByTestId('map-layer-control-pill').click()
  await page
    .getByTestId('map-layer-control')
    .getByRole('button', { name: 'Saved map' })
    .click()
  await expectReady(page)
})
