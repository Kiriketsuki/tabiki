import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { filesOf, SiteServer } from '@test/helpers/site-server'

// The hints load files early. A wrong hint loads a file two times, and the browser
// says so only in its console.
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 664 } })

let server: SiteServer
test.beforeEach(async () => {
  server = new SiteServer(filesOf(resolve('dist')))
  await server.open()
})
test.afterEach(() => server.close())

const coverHints = (page: Page) =>
  page.locator('link[rel="modulepreload"][href*="OpenLinkView"]')

test('a start loads each file of the database once', async ({ page }) => {
  await page.goto(server.origin + '/')
  await expect(page.getByText('No trips yet.')).toBeVisible()
  const engine = server.asked.filter((path) => path.includes('wa-sqlite-async'))
  // The engine itself and its script.
  expect(engine).toHaveLength(2)
  expect(new Set(server.asked).size).toBe(server.asked.length)
  await expect(coverHints(page)).toHaveCount(0)
})

test('a shared link asks for its cover early, and for each file once', async ({
  page,
}) => {
  await page.goto(server.origin + '/s')
  await expect(page.getByText('The travel plan of your group.')).toBeVisible()
  await expect(coverHints(page)).toHaveCount(1)
  const cover = server.asked.filter((path) => path.includes('OpenLinkView'))
  // The page and its style.
  expect(cover).toHaveLength(2)
  expect(new Set(server.asked).size).toBe(server.asked.length)
})

test('the first words need no other file than the style', async ({ page }) => {
  // The engine never comes, as on a very slow signal.
  await page.route(/\/assets\/.*\.(?:js|wasm)$/, () => undefined)
  await page.goto(server.origin + '/s', { waitUntil: 'commit' })
  await expect(page.getByText('Opening your trips.')).toBeVisible()
  const first = server.asked.slice(0, 3).join(' ')
  expect(first).toMatch(/boot\.js/)
  expect(first).toMatch(/index-[\w-]+\.css/)
})
