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

const PLANNER_FILE =
  /\/assets\/(?:places|ImportView|ShareView|backup-service)-[\w-]+\.js$/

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

test('Issue 452: first visit holds no planner files, and the first own trip caches them for flight mode', async ({
  page,
  context,
}) => {
  await stubNetwork(page)
  await page.goto(`${server.origin}/`)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)

  expect(await cachedPlannerUrls(page)).toEqual([])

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

  const cached = await cachedPlannerUrls(page)
  expect(cached.some((path) => PLANNER_FILE.test(path))).toBe(true)

  server.isCut = true
  await context.setOffline(true)

  await page.goto(`${server.origin}/import`)
  await expect(page.getByRole('heading', { name: 'Import trip' })).toBeVisible({
    timeout: 20_000,
  })
})
