import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { extname, join, resolve, sep } from 'node:path'
import { once } from 'node:events'
import { expect, test, type Page } from '@playwright/test'
import { build } from 'vite'
import { sampleDevice } from '@test/helpers/backup-device'
import { openStoredDatabase } from '@test/helpers/real-database'

const version = '27 December 2026, abc1234'
const notice = 'A new version of Tabiki is ready.'
const types: Record<string, string> = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.css': 'text/css',
  '.html': 'text/html',
  '.webmanifest': 'application/manifest+json',
}

function files(root: string) {
  const listing = new Map<string, string>()
  for (const file of readdirSync(root, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!file.isFile()) continue
    const path = join(file.parentPath, file.name)
    listing.set(path.slice(root.length).split(sep).join('/'), path)
  }
  return listing
}

// The first site is the normal production build. Publish a second real build on
// the same origin, with a new migration that proves it found the existing trips.
let first: ReturnType<typeof files>
let second: ReturnType<typeof files>
let site: ReturnType<typeof files>
let origin: string
const server = createServer((request, response) => {
  const url = new URL(request.url!, 'http://127.0.0.1')
  const file =
    site.get(url.pathname) ??
    (request.headers.accept?.includes('text/html')
      ? site.get('/index.html')
      : undefined)
  if (!file) {
    response.writeHead(404).end()
    return
  }
  const body = readFileSync(file)
  response.writeHead(200, {
    'Content-Length': body.length,
    'Content-Type': types[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': 'no-store',
  })
  response.end(body)
})

test.describe.configure({ mode: 'serial', timeout: 120_000 })
test.use({ hasTouch: true, viewport: { width: 390, height: 664 } })

test.beforeAll(async ({}, info) => {
  const outDir = join(info.project.outputDir, 'update-' + info.workerIndex)
  await build({
    logLevel: 'error',
    build: { outDir },
    define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(version) },
    plugins: [
      {
        name: 'test-app-migration',
        enforce: 'pre',
        transform(code, id) {
          if (!id.endsWith('/src/shared/db/migrations/index.ts')) return
          return (
            code +
            `
          migrations.push({
            version: 999, name: 'after_update',
            up: db => db.execute('CREATE TABLE after_update AS SELECT id FROM trips'),
            down: db => db.execute('DROP TABLE after_update'),
          })`
          )
        },
      },
    ],
  })
  first = files(resolve('dist'))
  second = files(outDir)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No test server')
  origin = 'http://127.0.0.1:' + address.port
})

test.afterAll(() => {
  server.close()
  server.closeAllConnections()
})

test.beforeEach(async ({ page }) => {
  site = first
  await page.goto(origin + '/settings')
  await expect(page.getByText('Version local build')).toBeVisible({
    timeout: 45_000,
  })
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          if (navigator.serviceWorker.controller) return 'controlled'
          const sw = await navigator.serviceWorker.getRegistration()
          return {
            online: navigator.onLine,
            visibility: document.visibilityState,
            installing: sw?.installing?.state,
            active: sw?.active?.state,
            cache: await caches.keys(),
          }
        }),
      { timeout: 35_000 },
    )
    .toBe('controlled')
  await expect(page.getByText(notice)).toHaveCount(0)
})

async function publish(page: Page) {
  site = second
  await page.bringToFront()
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange')),
  )
  await expect(page.getByText(notice)).toBeVisible({ timeout: 30_000 })
}

async function restoreTrips(page: Page) {
  const { backup } = await sampleDevice()
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'sample.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(await backup.create()),
  })
  await expect(page.getByRole('status')).toContainText('restored 2 trips')
}

test('an offline return keeps the installed app', async ({ page, context }) => {
  await context.setOffline(true)
  site = second
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange')),
  )
  await page.reload()
  await expect(page.getByText('Version local build')).toBeVisible()
  await expect(page.getByText(notice)).toHaveCount(0)
})

test('a waiting version starts before the database and loads at most once more', async ({
  page,
}, info) => {
  await restoreTrips(page)
  await page.reload()
  await expect(page.getByText('Version local build')).toBeVisible()
  await publish(page)
  // Count documents. Router history changes also fire framenavigated.
  await page.addInitScript(() => {
    const loads = Number(sessionStorage.getItem('test:loads'))
    sessionStorage.setItem('test:loads', String(loads + 1))
  })
  await page.goto(origin + '/settings')
  await expect(page.getByText('Version ' + version)).toBeVisible({
    timeout: 15000,
  })
  const loads = await page.evaluate(() =>
    Number(sessionStorage.getItem('test:loads')),
  )
  expect(loads).toBeGreaterThan(0)
  expect(loads).toBeLessThanOrEqual(2)
  await expect(page.getByText(notice)).toHaveCount(0)
  const db = await openStoredDatabase(page, info.outputPath('updated.db'))
  expect(db.prepare('SELECT count(*) AS n FROM after_update').get()?.n).toBe(2)
  db.close()
})

test('only the window that taps Update reloads', async ({ page, context }) => {
  await restoreTrips(page)
  await page.goto(origin + '/trips/portugal-sample/bookings/new')
  const name = page.getByLabel('Name', { exact: true })
  await name.fill('Lisbon walking tour')
  const other = await context.newPage()
  await other.goto(origin + '/settings')
  await expect(other.getByText('Version local build')).toBeVisible()
  await publish(page)
  await expect(name).toHaveValue('Lisbon walking tour')
  await other.goto(origin + '/settings')
  await expect(other.getByText('Version local build')).toBeVisible()
  await expect(other.getByText(notice)).toBeVisible()
  await other.getByRole('button', { name: 'Update', exact: true }).tap()
  await expect(other.getByText('Version ' + version)).toBeVisible({
    timeout: 15000,
  })
  await expect(name).toHaveValue('Lisbon walking tour')
  await expect(page.getByText(notice)).toBeVisible()
  await page.getByRole('button', { name: 'Update', exact: true }).tap()
  await expect(name).toHaveValue('')
  await page.getByRole('link', { name: 'Settings' }).tap()
  await expect(page.getByText('Version ' + version)).toBeVisible()
})
