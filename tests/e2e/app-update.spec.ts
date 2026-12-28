import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, type BrowserContext, type Page } from '@playwright/test'
import { build } from 'vite'
import { sampleDevice } from '@test/helpers/backup-device'
import { test } from '@test/helpers/disk-profile'
import { openStoredDatabase } from '@test/helpers/real-database'
import {
  keptViewer,
  restoreTicket,
  restoreTicketHere,
} from '@test/helpers/restore-ticket'
import { filesOf, SiteServer, type SiteFiles } from '@test/helpers/site-server'

const version = '27 December 2026, abc1234'
const notice = 'A new version of Tabiki is ready.'
// The first site is the normal production build. Publish a second real build on
// the same origin, with a new migration that proves it found the existing trips.
let first: SiteFiles
let second: SiteFiles
let server: SiteServer
/** The version before the late PDF viewer. Its offline copy holds the viewer. */
let live: SiteFiles
/** The second build with another viewer, as after an update of PDF.js. */
let newViewer: SiteFiles
let origin: string
const VIEWER = /^\/assets\/pdf\.(?:worker\.)?min-[\w-]+\.mjs$/

function withOldWorker(from: SiteFiles, folder: string): SiteFiles {
  const viewer = [...from.keys()].filter((path) => VIEWER.test(path))
  const entries = viewer.map(
    (path) => `{url:"${path.slice(1)}",revision:null},`,
  )
  const worker = readFileSync(from.get('/sw.js')!, 'utf8')
  const old = worker
    .slice(worker.indexOf('// workbox\n'))
    .replace('[{url:"', `[${entries.join('')}{url:"`)
  if (
    viewer.length !== 2 ||
    !old.includes(entries.join('')) ||
    old.includes('tabiki-pdf-viewer')
  )
    throw new Error('The worker of the live version is not right.')
  const path = join(folder, 'old-sw.js')
  // That worker also took over the page of the first visit.
  const claim = "addEventListener('activate', () => clients.claim())\n"
  writeFileSync(path, claim + old)
  return new Map([...from, ['/sw.js', path]])
}

test.describe.configure({ mode: 'serial', timeout: 120_000 })
test.use({ hasTouch: true, viewport: { width: 390, height: 664 } })

/** Builds the next version of the app, with a migration of its own. */
async function buildNext(outDir: string, viewer?: string): Promise<void> {
  await build({
    logLevel: 'error',
    build: {
      outDir,
      // A new version of PDF.js gives its files new names.
      rollupOptions: {
        output: {
          assetFileNames: ({ names }) =>
            viewer && /^pdf\..*min\.mjs$/.test(names[0] ?? '')
              ? `assets/[name]-${viewer}[extname]`
              : 'assets/[name]-[hash][extname]',
        },
      },
    },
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
}

test.beforeAll(async ({}, info) => {
  // It builds the app two times, and other tests run beside it.
  test.setTimeout(300_000)
  const folder = (name: string) =>
    join(info.project.outputDir, `update-${name}-${info.workerIndex}`)
  const outDir = folder('second')
  await buildNext(outDir)
  await buildNext(folder('viewer'), 'NewViewer')
  first = filesOf(resolve('dist'))
  second = filesOf(outDir)
  live = withOldWorker(first, outDir)
  newViewer = filesOf(folder('viewer'))
  server = new SiteServer(first)
  await server.open()
  origin = server.origin
})

test.afterAll(() => server.close())

test.beforeEach(async ({ page }, { title }) => {
  server.isMissing = () => false
  server.isCut = false
  server.site = title.includes('from the live version') ? live : first
  await startFirst(page)
})

/** Opens the first version and waits until the offline worker holds it. */
async function startFirst(page: Page): Promise<void> {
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
}

async function publish(page: Page, site = second) {
  server.site = site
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
  server.site = second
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

/** Looks for a new version and waits for the end of its installation. */
const lookForVersion = (page: Page) =>
  page.evaluate(async () => {
    const worker = await navigator.serviceWorker.getRegistration()
    await worker?.update().catch(() => undefined)
    const { installing } = worker ?? {}
    if (installing) {
      await new Promise<void>((done) => {
        installing.addEventListener('statechange', () => done())
      })
    }
    return worker?.waiting ? 'waits' : 'nothing new'
  })

test('a new version of which only the first file came does not wait', async ({
  page,
}) => {
  server.site = second
  server.isMissing = (path) => path !== '/sw.js'
  expect(await lookForVersion(page)).toBe('nothing new')
  server.isMissing = () => false
  await publish(page)
  await startNewVersion(page)
})

const NO_SPACE = 'A new version of Tabiki does not fit on this device.'

test('a full phone says that the new version does not fit', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can limit the space.')
  const devTools = await context.newCDPSession(page)
  const used = await page.evaluate(
    async () => (await navigator.storage.estimate()).usage ?? 0,
  )
  await devTools.send('Storage.overrideQuotaForOrigin', {
    origin,
    quotaSize: used + 200_000,
  })
  server.site = second
  expect(await lookForVersion(page)).toBe('nothing new')
  await expect(page.getByText(NO_SPACE)).toBeVisible()
  await expect(page.getByText('Version local build')).toBeVisible()

  // The person makes space.
  await devTools.send('Storage.overrideQuotaForOrigin', { origin })
  await expect.poll(() => lookForVersion(page)).toBe('waits')
  await expect(page.getByText(NO_SPACE)).toHaveCount(0)
  await startNewVersion(page)
})

test('a lost signal says nothing about space', async ({ page }) => {
  server.site = second
  server.isMissing = (path) => path !== '/sw.js'
  expect(await lookForVersion(page)).toBe('nothing new')
  // The worker sends its message before the installation ends.
  await page.waitForTimeout(500)
  await expect(page.getByText(NO_SPACE)).toHaveCount(0)
})

test('a version that waits without its code goes away with the next version', async ({
  page,
}, info) => {
  // The versions before had a worker of two files. When the second file did not come,
  // the browser kept a worker without code.
  const empty = info.outputPath('empty-sw.js')
  writeFileSync(empty, '// The second file did not come.\n')
  server.site = new Map([...first, ['/sw.js', empty]])
  await expect.poll(() => lookForVersion(page)).toBe('waits')
  server.site = second
  await startNewVersion(page)
})

test.describe('after all windows close', () => {
  /** A file that a browser shows as text. So its page is a window without the app. */
  const TEXT = '/boot.js'
  /** A window that opens too often keeps the old worker in use in Firefox. */
  const patient = { intervals: [1_500], timeout: 60_000 }

  /** Closes each window. The browser then starts a version that waits. */
  async function closeWindows(phone: BrowserContext): Promise<void> {
    const blank = await phone.newPage()
    for (const page of phone.pages()) if (page !== blank) await page.close()
    await expect
      .poll(async () => {
        const page = await phone.newPage()
        await page.goto(origin + TEXT)
        const isWaiting = await page.evaluate(async () => {
          const worker = await navigator.serviceWorker.getRegistration()
          return !!worker?.installing || !!worker?.waiting
        })
        await page.close()
        return isWaiting
      }, patient)
      .toBe(false)
  }

  async function opensWithoutSignal(phone: BrowserContext, name: string) {
    server.isCut = true
    const page = await phone.newPage()
    await page.goto(origin + '/settings')
    await expect(page.getByText('Version ' + name)).toBeVisible({
      timeout: 15_000,
    })
  }

  test('the update from the live version opens without a signal', async ({
    openPhone,
  }) => {
    const phone = await openPhone()
    // Most files are the same in both versions, and the update does not load them again.
    const page = await phone.newPage()
    await startFirst(page)
    await publish(page)
    await closeWindows(phone)
    await opensWithoutSignal(phone, version)
  })

  test('the old version stays when only the first file of an update came', async ({
    openPhone,
  }) => {
    const phone = await openPhone()
    const page = await phone.newPage()
    await startFirst(page)
    server.site = second
    server.isMissing = (path) => path !== '/sw.js' && path !== TEXT
    await lookForVersion(page)
    await closeWindows(phone)
    await opensWithoutSignal(phone, 'local build')
  })

  test('one start with a signal repairs a phone with a worker without code', async ({
    openPhone,
  }, info) => {
    const phone = await openPhone()
    const page = await phone.newPage()
    await startFirst(page)
    const empty = info.outputPath('empty-sw.js')
    writeFileSync(empty, '// The second file did not come.\n')
    server.site = new Map([...first, ['/sw.js', empty]])
    await expect.poll(() => lookForVersion(page)).toBe('waits')
    await closeWindows(phone)
    server.isCut = true
    const broken = await phone.newPage()
    await expect(broken.goto(origin + '/settings')).rejects.toThrow()

    server.isCut = false
    server.site = second
    const online = await phone.newPage()
    await online.goto(origin + '/settings')
    await expect(online.getByText('Version ' + version)).toBeVisible()
    await expect(online.getByText(notice)).toBeVisible({ timeout: 30_000 })
    await closeWindows(phone)
    await opensWithoutSignal(phone, version)
  })
})

test.describe('the files of the version before', () => {
  /** The page files of a version that the other one does not have. */
  const onlyIn = (site: SiteFiles, other: SiteFiles): string[] =>
    [...site.keys()].filter(
      (path) => /^\/assets\/[^/]+\.(?:js|css)$/.test(path) && !other.has(path),
    )

  const keptFiles = (page: Page): Promise<string[]> =>
    page.evaluate(async () => {
      const kept: string[] = []
      for (const name of await caches.keys()) {
        const files = await (await caches.open(name)).keys()
        kept.push(...files.map(({ url }) => new URL(url).pathname))
      }
      return kept
    })

  const countOf = async (page: Page, files: string[]): Promise<number> => {
    const kept = await keptFiles(page)
    return files.filter((path) => kept.includes(path)).length
  }

  const startFile = (site: SiteFiles): string =>
    / src="(\/assets\/[^"]+)"/.exec(
      readFileSync(site.get('/index.html')!, 'utf8'),
    )![1]

  test('go away after the start of the new version', async ({ page }) => {
    await publish(page)
    const old = onlyIn(first, second)
    expect(await countOf(page, old)).toBeGreaterThan(5)
    await startNewVersion(page)
    await expect.poll(() => countOf(page, old), { timeout: 30_000 }).toBe(0)
    const current = [...onlyIn(second, first), startFile(second)]
    expect(await countOf(page, current)).toBe(current.length)
  })

  test('stay for an old window, which still opens each of its pages', async ({
    page,
    context,
  }) => {
    const other = await context.newPage()
    await other.goto(origin + '/settings')
    await publish(page)
    await other.getByRole('button', { name: 'Update', exact: true }).tap()
    await expect(other.getByText('Version ' + version)).toBeVisible({
      timeout: 15_000,
    })
    // The new window asks to delete the old files five seconds after its start.
    await other.waitForTimeout(8_000)
    const old = onlyIn(first, second)
    // The server has only the files of the new version now.
    const answers = await page.evaluate(
      (files) =>
        Promise.all(files.map((file) => fetch(file).then(({ ok }) => ok))),
      old,
    )
    expect(answers).toEqual(old.map(() => true))
    await page.close()
    await other.reload()
    await expect.poll(() => countOf(other, old), { timeout: 30_000 }).toBe(0)
  })

  test('two updates with a quit after each open without a signal', async ({
    openPhone,
  }) => {
    let phone = await openPhone()
    await startFirst(await phone.newPage())
    for (const site of [second, newViewer]) {
      const [page] = phone.pages().slice(-1)
      server.isCut = false
      server.site = site
      await expect.poll(() => lookForVersion(page)).toBe('waits')
      // Firefox loses a version whose takeover still works during the quit (#505).
      phone = await openPhone()
      server.isCut = true
      const later = await phone.newPage()
      await later.goto(origin + '/settings')
      await expect(
        later.getByText(/Version (local build|27 December)/),
      ).toBeVisible()
    }
    // A browser can start the last version one start later.
    server.isCut = false
    phone = await openPhone()
    const page = await phone.newPage()
    await page.goto(origin + '/settings')
    await expect
      .poll(() => page.locator('script[type=module][src]').getAttribute('src'))
      .toBe(startFile(newViewer))
    const old = [...onlyIn(first, newViewer), ...onlyIn(second, newViewer)]
    await expect.poll(() => countOf(page, old), { timeout: 30_000 }).toBe(0)
  })
})

const TICKET = '/trips/portugal-sample/bookings/sample-flight-out'

async function openTicketOffline(page: Page) {
  await page.goto(origin + TICKET)
  await page.getByRole('button', { name: 'Open ticket.pdf' }).tap()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('1 of 2')).toBeVisible({ timeout: 20_000 })
  await expect(dialog.getByRole('alert')).toHaveCount(0)
}

/** The new version takes over when the app starts again. */
async function startNewVersion(page: Page) {
  // A start waits only three seconds for the new version. A busy computer can need
  // more, and then the next start gets it.
  await expect(async () => {
    await page.goto(origin + '/settings')
    await expect(page.getByText('Version ' + version)).toBeVisible({
      timeout: 8_000,
    })
  }).toPass({ timeout: 60_000 })
}

test.describe('the PDF viewer', () => {
  test('stays through the update from the live version', async ({
    page,
    context,
  }) => {
    await restoreTicket(page, 'ticket.pdf', 'EXAMPLE1', origin)
    // The live version keeps the viewer only in its offline copy.
    await page.evaluate(() => caches.delete('tabiki-pdf-viewer'))
    // The old copy already holds the viewer, so the update needs no server for it.
    server.isMissing = (path) => VIEWER.test(path)
    await publish(page)
    await startNewVersion(page)
    await context.setOffline(true)
    await openTicketOffline(page)
  })

  for (const viewer of ['the same viewer', 'another viewer']) {
    test(`is there for a ticket that comes while the update from the live version waits with ${viewer}`, async ({
      page,
      context,
    }) => {
      await publish(page, viewer === 'another viewer' ? newViewer : second)
      // The live version does not keep the viewer apart, and it never asks for it.
      server.isMissing = (path) => VIEWER.test(path)
      const before = await keptViewer(page)
      await restoreTicketHere(page, 'ticket.pdf')
      expect(before).toHaveLength(2)
      await context.setOffline(true)
      // The new version also starts without a signal, when no page is open any more.
      let later = await context.newPage()
      await page.close()
      await expect(async () => {
        // The browser changes the version a moment after the last page closed.
        await later.close()
        later = await context.newPage()
        await later.goto(origin + '/settings')
        await expect(later.getByText('Version ' + version)).toBeVisible({
          timeout: 5_000,
        })
      }).toPass({ timeout: 60_000 })
      await openTicketOffline(later)
    })
  }

  test('leaves a phone without a file in the update from the live version', async ({
    page,
  }) => {
    await publish(page)
    await startNewVersion(page)
    // A browser can refuse the older file store, as WebKit does here. Then nobody knows
    // if the phone has a ticket, and it keeps the viewer.
    const canTell = await page.evaluate(() =>
      navigator.storage.getDirectory().then(
        () => true,
        () => false,
      ),
    )
    await expect
      .poll(async () => (await keptViewer(page)).length, { timeout: 30_000 })
      .toBe(canTell ? 0 : 2)
  })

  test('keeps the old version until a new viewer is complete', async ({
    page,
    context,
  }) => {
    await restoreTicket(page, 'ticket.pdf', 'EXAMPLE1', origin)
    const check = () => lookForVersion(page)
    server.site = newViewer
    server.isMissing = (path) => path.includes('worker.min-NewViewer')
    expect(await check()).toBe('nothing new')
    await context.setOffline(true)
    await page.goto(origin + '/settings')
    await expect(page.getByText('Version local build')).toBeVisible()
    await openTicketOffline(page)

    await context.setOffline(false)
    server.isMissing = () => false
    await expect.poll(check, { timeout: 30_000 }).toBe('waits')
    // A version that waits already holds its complete viewer.
    const kept = await keptViewer(page)
    expect(kept.filter((path) => path.includes('NewViewer'))).toHaveLength(2)
    await startNewVersion(page)
    await context.setOffline(true)
    await openTicketOffline(page)
    await expect
      .poll(async () => (await keptViewer(page)).join(), { timeout: 30_000 })
      .toMatch(/^[^,]*NewViewer[^,]*,[^,]*NewViewer[^,]*$/)
  })
})
