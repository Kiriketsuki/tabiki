import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { stubNetwork } from '@test/helpers/real-database'
import { filesOf, SiteServer } from '@test/helpers/site-server'

test.use({ hasTouch: true, viewport: { width: 390, height: 664 } })
test.describe.configure({ timeout: 90_000 })

let server: SiteServer
test.beforeAll(async () => {
  server = new SiteServer(filesOf(resolve('dist')))
  await server.open()
})
test.afterAll(() => server.close())
test.beforeEach(() => (server.isCut = false))

async function cachedPlannerUrls(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const urls: string[] = []
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const req of await cache.keys()) {
        urls.push(new URL(req.url).pathname)
      }
    }
    return urls.filter((path) =>
      /^\/assets\/(?:places|ImportView|ShareView|backup-service)-[\w-]+\.js$/.test(
        path,
      ),
    )
  })
}

test('Issue 452: a shared-trip visit loads no planner files, and the first own trip caches them for flight mode', async ({
  page,
  context,
}) => {
  await stubNetwork(page)
  await page.goto(`${server.origin}/s`)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)

  expect(await cachedPlannerUrls(page)).toEqual([])

  await page.goto(`${server.origin}/`)
  await page
    .getByRole('button', { name: 'New trip', exact: true })
    .first()
    .tap()
  const dialog = page.getByRole('dialog', { name: 'New trip' })
  await dialog.getByLabel('Name').fill('Kyoto Spring')
  await dialog.getByLabel('Where to?').fill('kyoto')
  await page
    .getByRole('list', { name: 'Places' })
    .getByRole('button')
    .first()
    .tap()
  await dialog.getByRole('button', { name: 'Create trip' }).tap()
  await page.waitForURL(/\/trips\//)

  await expect
    .poll(async () => (await cachedPlannerUrls(page)).length, {
      timeout: 20_000,
    })
    .toBeGreaterThanOrEqual(4)

  server.isCut = true
  await context.setOffline(true)

  await page.goto(`${server.origin}/import`)
  await expect(page.getByRole('heading', { name: 'Import trip' })).toBeVisible({
    timeout: 20_000,
  })
})

test('Issue 452: deleting all trips keeps planner files so offline restore and import work after reload', async ({
  page,
  context,
}) => {
  await stubNetwork(page)
  await page.goto(`${server.origin}/`)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)

  await page
    .getByRole('button', { name: 'New trip', exact: true })
    .first()
    .tap()
  const dialog = page.getByRole('dialog', { name: 'New trip' })
  await dialog.getByLabel('Name').fill('Osaka Autumn')
  await dialog.getByRole('button', { name: 'Create trip' }).tap()
  await page.waitForURL(/\/trips\//)

  await expect
    .poll(async () => (await cachedPlannerUrls(page)).length, {
      timeout: 20_000,
    })
    .toBeGreaterThanOrEqual(4)

  await page.getByRole('link', { name: 'Settings' }).tap()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save a backup' }).tap(),
  ])
  const backupPath = await download.path()
  expect(backupPath).toBeTruthy()

  await page.getByRole('button', { name: 'Delete all trips' }).tap()
  await page.getByRole('button', { name: 'Delete all trips' }).last().tap()
  await page.waitForURL(`${server.origin}/`)

  server.isCut = true
  await context.setOffline(true)
  await page.reload()

  expect((await cachedPlannerUrls(page)).length).toBeGreaterThanOrEqual(4)

  await page.getByRole('link', { name: 'Settings' }).tap()
  await page.locator('input[type="file"]').setInputFiles(backupPath!)
  await expect(page.getByText('Tabiki restored one trip.')).toBeVisible({
    timeout: 20_000,
  })

  await page.goto(`${server.origin}/import`)
  await expect(page.getByRole('heading', { name: 'Import trip' })).toBeVisible({
    timeout: 20_000,
  })
})
